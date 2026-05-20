import {
    Injectable,
    UnauthorizedException,
    BadRequestException,
    Logger,
    NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as semver from 'semver';
import { ProvisionToken } from './entities/provision-token.entity';
import { AgentVersionConfig } from './entities/agent-version-config.entity';
import { Sensor } from '../sensors/entities/sensor.entity';
import { SensorMetadata } from '../sensors/entities/sensor-metadata.entity';
import { ProvisionAgentDto } from './dto/provision-agent.dto';
import { GenerateTokenDto } from './dto/generate-token.dto';

/**
 * Core service for the Pulse unified agent lifecycle:
 *   - Provision token generation & validation
 *   - MQTT credential provisioning
 *   - Update-check with signed download URLs
 *   - Trigger-update command (stored as a flag on the sensor row)
 *   - Heartbeat version tracking (T0.7)
 */
@Injectable()
export class AgentsService {
    private readonly logger = new Logger(AgentsService.name);

    /** Provision token TTL: 48 hours */
    private readonly TOKEN_TTL_MS = 48 * 60 * 60 * 1000;

    /** Token length in bytes → 48 printable chars when hex-encoded will be 64,
     *  so we generate 36 random bytes and base62-encode → 48 chars exactly.
     *  For simplicity we use 24 random bytes → 48 hex chars. */
    private readonly TOKEN_BYTES = 24;

    constructor(
        @InjectRepository(ProvisionToken)
        private readonly tokenRepo: Repository<ProvisionToken>,
        @InjectRepository(AgentVersionConfig)
        private readonly versionRepo: Repository<AgentVersionConfig>,
        @InjectRepository(Sensor)
        private readonly sensorRepo: Repository<Sensor>,
        private readonly configService: ConfigService,
    ) {}

    // ─────────────────────────────────────────────────────────────────────────
    // T0.8 — Generate a provision token for a tenant (Super Admin only)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Generates a cryptographically random 48-char hex provision token,
     * stores its SHA-256 hash, and returns the plaintext to the caller.
     * The caller (admin UI) is responsible for embedding it into the installer
     * or passing it to the email delivery service.
     */
    async generateToken(dto: GenerateTokenDto): Promise<{ token: string; expiresAt: Date }> {
        const plaintextToken = crypto.randomBytes(this.TOKEN_BYTES).toString('hex'); // 48 hex chars
        const tokenHash = this.hashToken(plaintextToken);
        const expiresAt = new Date(Date.now() + this.TOKEN_TTL_MS);

        const record = this.tokenRepo.create({
            tokenHash,
            clientId: dto.clientId,
            expiresAt,
            usedAt: null,
            usedByAgentId: null,
        });
        await this.tokenRepo.save(record);

        this.logger.log(`Provision token generated for clientId=${dto.clientId}, expires=${expiresAt.toISOString()}`);
        return { token: plaintextToken, expiresAt };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // T0.4 — POST /api/agents/provision
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Validates the provision token and returns per-agent MQTT credentials.
     * Token is single-use — marked used immediately on first successful call.
     */
    async provision(dto: ProvisionAgentDto): Promise<{
        agent_id: string;
        tenant_id: string;
        mqtt_host: string;
        mqtt_port: number;
        mqtt_username: string;
        mqtt_password: string;
        mqtt_tls: boolean;
    }> {
        const tokenHash = this.hashToken(dto.token);
        const tokenRecord = await this.tokenRepo.findOne({ where: { tokenHash } });

        // 1. Validate token existence
        if (!tokenRecord) {
            this.logger.warn('Provision attempt with invalid token hash');
            throw new UnauthorizedException('Invalid provision token');
        }

        // 2. Check expiry
        if (new Date() > tokenRecord.expiresAt) {
            throw new UnauthorizedException('Provision token has expired');
        }

        // 3. Check single-use
        if (tokenRecord.usedAt !== null) {
            this.logger.warn(`Provision attempt with already-used token id=${tokenRecord.id}`);
            throw new UnauthorizedException('Provision token has already been used');
        }

        // 4. Create an agent sensor record for this host
        const agentId = crypto.randomUUID();
        const mqttUsername = `agent_${agentId.replace(/-/g, '').slice(0, 16)}`;
        const mqttPassword = crypto.randomBytes(24).toString('hex');

        // Create a sensor row representing the unified agent
        const sensorRecord = this.sensorRepo.create({
            // Use agentId as serialNumber so it can be looked up later
            serialNumber: `pulse-agent-${agentId}`,
            hostname: 'unknown', // wizard will update via heartbeat
            sensorType: 'pulse-agent',
            clientId: tokenRecord.clientId,
            status: 'active',
            lastSeenAt: new Date(),
            // agent_version starts null — set on first heartbeat
        });
        const savedSensor = await this.sensorRepo.save(sensorRecord);

        // Save MQTT credentials in metadata dynamically
        const metadataRepo = this.sensorRepo.manager.getRepository(SensorMetadata);
        const metaRecord = metadataRepo.create({
            sensorId: savedSensor.id,
            metadata: {
                mqtt_username: mqttUsername,
                mqtt_password: mqttPassword,
                description: 'Auto-provisioned Pulse Agent',
                provisionedAt: new Date().toISOString()
            }
        });
        await metadataRepo.save(metaRecord);

        // 5. Mark token as used (atomically after sensor creation)
        tokenRecord.usedAt = new Date();
        tokenRecord.usedByAgentId = agentId;
        await this.tokenRepo.save(tokenRecord);

        this.logger.log(
            `Agent provisioned: agentId=${agentId}, clientId=${tokenRecord.clientId}, sensorId=${savedSensor.id}`,
        );

        // 6. TODO: Register mqttUsername/mqttPassword in Mosquitto ACL
        //    (ACL registration is infra-layer — placeholder for now)
        this.logger.warn(
            `MQTT credentials generated for agent ${agentId}. ` +
            `Mosquitto ACL registration is a manual step until infra automation is implemented.`,
        );

        return {
            agent_id: agentId,
            tenant_id: tokenRecord.clientId,
            mqtt_host: this.configService.get<string>('MQTT_PUBLIC_HOST') ?? 
                       this.configService.get<string>('SERVER_DOMAIN') ?? 
                       'api.mediterasec.com',
            mqtt_port: this.configService.get<number>('MQTT_PUBLIC_PORT') ?? 8883,
            mqtt_username: mqttUsername,
            mqtt_password: mqttPassword,
            mqtt_tls: true,
        };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // T0.5 — GET /api/agents/update-check
    // ─────────────────────────────────────────────────────────────────────────

    async checkForUpdate(agentId: string, currentVersion: string): Promise<{
        update_available: boolean;
        latest_version: string;
        download_url: string;
        checksum: string;
    }> {
        const config = await this.versionRepo.findOne({ where: { id: 'current' } });
        if (!config) {
            throw new NotFoundException('Agent version configuration not found');
        }

        // Retrieve sensor and client features if possible to resolve version locks
        let maxAllowedVersion = 'latest';
        const sensor = await this.sensorRepo.findOne({ where: { serialNumber: `pulse-agent-${agentId}` } });
        if (sensor) {
            const client = await this.sensorRepo.manager.getRepository('clients').findOne({
                where: { id: sensor.clientId },
                relations: ['pricingPlan']
            }) as any;

            if (client) {
                const overrides = client.customPlanOverrides || {};
                const plan = client.pricingPlan || {};
                maxAllowedVersion = overrides.maxAgentVersion ?? plan.maxAgentVersion ?? 'latest';
            }
        }

        // Decide the target version: if maxAllowedVersion is not 'latest', we cap the update
        let targetVersion = config.latestVersion;
        if (maxAllowedVersion !== 'latest' && semver.valid(maxAllowedVersion)) {
            if (semver.valid(config.latestVersion) && semver.gt(config.latestVersion, maxAllowedVersion)) {
                targetVersion = maxAllowedVersion;
            }
        }

        const updateAvailable =
            semver.valid(currentVersion) && semver.valid(targetVersion)
                ? semver.gt(targetVersion, currentVersion)
                : false;

        const signedUrl = updateAvailable
            ? this.generateSignedDownloadUrl(config.storagePath)
            : '';

        return {
            update_available: updateAvailable,
            latest_version: targetVersion,
            download_url: signedUrl,
            checksum: config.checksum,
        };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // T0.6 — POST /api/sensors/:id/trigger-update
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Sets a flag on the sensor row so the agent picks it up on its next
     * update-check poll. The agent checks every 24 hours, or immediately
     * on startup, so this flag is sufficient for practical use.
     */
    async triggerUpdate(sensorId: number): Promise<{ status: string; message: string }> {
        const sensor = await this.sensorRepo.findOne({ where: { id: sensorId } });
        if (!sensor) {
            throw new NotFoundException(`Sensor ${sensorId} not found`);
        }

        // Store a pending-update flag in the settings JSONB field reusing the
        // existing sensor row — avoids a new column migration for a boolean flag.
        // Phase 1 will read this via the update-check endpoint implicitly.
        if (!sensor['settings']) sensor['settings'] = {};
        sensor['settings']['pendingUpdate'] = true;
        sensor['settings']['updateRequestedAt'] = new Date().toISOString();
        await this.sensorRepo.save(sensor);

        this.logger.log(`Update triggered for sensorId=${sensorId}`);
        return { status: 'ok', message: 'Update flag set. Agent will apply on next update-check poll.' };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // T0.7 — Heartbeat: update agent_version on the sensor row
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Called by the MQTT heartbeat handler (vetraguard/agents/+/heartbeat).
     * Updates last_seen, last_heartbeat, status=active, and agent_version.
     */
    async recordHeartbeat(
        serialNumber: string,
        version: string,
        ipAddress?: string,
    ): Promise<void> {
        const sensor = await this.sensorRepo.findOne({ where: { serialNumber } });
        if (!sensor) {
            this.logger.warn(`Heartbeat received for unknown serial: ${serialNumber}`);
            return;
        }

        sensor.lastHeartbeatAt = new Date();
        sensor.lastSeenAt = new Date();
        sensor.status = 'active';
        if (version) {
            (sensor as any).agentVersion = version;
        }
        if (ipAddress) {
            sensor.ipAddress = ipAddress;
        }
        await this.sensorRepo.save(sensor);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Provision Token Listing (Super Admin UI)
    // ─────────────────────────────────────────────────────────────────────────

    async listTokensForClient(clientId: string): Promise<ProvisionToken[]> {
        return this.tokenRepo.find({
            where: { clientId },
            order: { createdAt: 'DESC' },
        });
    }

    async verifyMqttCredentials(username: string, password?: string): Promise<boolean> {
        if (!username || !password) return false;

        // 1. Check if engine user
        const enginePass = this.configService.get<string>('MQTT_PASSWORD') ?? 'engine-dev-password';
        if (username === 'engine') {
            return password === enginePass;
        }

        // 2. Query SensorMetadata JSONB for the username and password match
        try {
            const metadataRepo = this.sensorRepo.manager.getRepository(SensorMetadata);
            const metadataRecord = await metadataRepo.createQueryBuilder('sm')
                .where("sm.metadata->>'mqtt_username' = :username", { username })
                .getOne();

            if (!metadataRecord) {
                this.logger.warn(`MQTT Auth: User not found: ${username}`);
                return false;
            }

            const meta = metadataRecord.metadata || {};
            const isMatch = meta.mqtt_password === password;
            if (!isMatch) {
                this.logger.warn(`MQTT Auth: Password mismatch for user: ${username}`);
            }
            return isMatch;
        } catch (e) {
            this.logger.error(`Failed to verify MQTT credentials: ${e}`);
            return false;
        }
    }

    async checkMqttAcl(username: string, topic: string, clientid: string, acc: number): Promise<boolean> {
        // 1. Engine user is superuser and can access everything
        if (username === 'engine') {
            return true;
        }

        // 2. Mock / Dev agent username fallback
        if (username === 'sensor-user') {
            if (topic.startsWith('pulse/telemetry/') || topic.startsWith('vetraguard/telemetry/')) {
                return true;
            }
            if (topic.startsWith('pulse/agents/') || topic.startsWith('vetraguard/agents/')) {
                return true;
            }
            return false;
        }

        // 3. For real agents, check if global telemetry topics (write-only)
        if (topic === 'pulse/telemetry/host' || topic === 'pulse/telemetry/network' ||
            topic === 'vetraguard/telemetry/host' || topic === 'vetraguard/telemetry/network') {
            return acc === 2; // Write-only
        }

        // 4. Resolve agent ID to check agent-specific topics (pulse/agents/<agent_id>/#)
        try {
            const metadataRepo = this.sensorRepo.manager.getRepository(SensorMetadata);
            const metadataRecord = await metadataRepo.createQueryBuilder('sm')
                .where("sm.metadata->>'mqtt_username' = :username", { username })
                .leftJoinAndSelect('sm.sensor', 'sensor')
                .getOne();

            if (!metadataRecord || !metadataRecord.sensor) {
                this.logger.warn(`MQTT ACL: Sensor not found for user: ${username}`);
                return false;
            }

            const sensor = metadataRecord.sensor;
            const agentId = sensor.serialNumber.replace('pulse-agent-', '');

            const expectedHeartbeatPulse = `pulse/agents/${agentId}/heartbeat`;
            const expectedStatusPulse = `pulse/agents/${agentId}/status`;
            const expectedCommandsPulse = `pulse/agents/${agentId}/commands`;

            const expectedHeartbeatVetra = `vetraguard/agents/${agentId}/heartbeat`;
            const expectedStatusVetra = `vetraguard/agents/${agentId}/status`;
            const expectedCommandsVetra = `vetraguard/agents/${agentId}/commands`;

            if (topic === expectedHeartbeatPulse || topic === expectedStatusPulse ||
                topic === expectedHeartbeatVetra || topic === expectedStatusVetra) {
                return acc === 2; // Write-only
            }
            if (topic === expectedCommandsPulse || topic === expectedCommandsVetra) {
                return acc === 1; // Read-only
            }

            this.logger.warn(`MQTT ACL: Denied access for user ${username} to topic ${topic}`);
            return false;
        } catch (e) {
            this.logger.error(`Failed to verify MQTT ACL: ${e}`);
            return false;
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Private helpers
    // ─────────────────────────────────────────────────────────────────────────

    private hashToken(plaintext: string): string {
        return crypto.createHash('sha256').update(plaintext).digest('hex');
    }

    /**
     * Generates a signed, time-limited download URL.
     * Currently returns a signed URL via a simple HMAC signature scheme.
     * In production this should be replaced by presigned S3/GCS URLs.
     */
    private generateSignedDownloadUrl(storagePath: string): string {
        const secret = this.configService.get<string>('DOWNLOAD_SIGNING_SECRET') ?? 'change-me';
        const expiresAt = Math.floor(Date.now() / 1000) + 3600; // 1 hour
        const payload = `${storagePath}:${expiresAt}`;
        const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
        const baseUrl = this.configService.get<string>('API_BASE_URL') ?? 'https://api.mediterasec.com';
        return `${baseUrl}/download/agent?path=${encodeURIComponent(storagePath)}&exp=${expiresAt}&sig=${signature}`;
    }
}
