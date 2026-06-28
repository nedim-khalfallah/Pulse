import {
    Injectable,
    UnauthorizedException,
    BadRequestException,
    Logger,
    NotFoundException,
    ForbiddenException,
    OnModuleInit,
    OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as semver from 'semver';
import * as mqtt from 'mqtt';
import * as fs from 'fs';
import * as path from 'path';
import { ProvisionToken } from './entities/provision-token.entity';
import { AgentVersionConfig } from './entities/agent-version-config.entity';
import { Sensor } from '../sensors/entities/sensor.entity';
import { SensorMetadata } from '../sensors/entities/sensor-metadata.entity';
import { ProvisionAgentDto } from './dto/provision-agent.dto';
import { GenerateTokenDto } from './dto/generate-token.dto';
import { Client } from '../clients/entities/client.entity';
import * as jwt from 'jsonwebtoken';
import { NotificationsGateway } from '../notifications/notifications.gateway';

/**
 * Core service for the Pulse unified agent lifecycle:
 *   - Provision token generation & validation
 *   - MQTT credential provisioning
 *   - Update-check with signed download URLs
 *   - Trigger-update command (stored as a flag on the sensor row)
 *   - Heartbeat version tracking (T0.7)
 */
@Injectable()
export class AgentsService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(AgentsService.name);
    private mqttClient: mqtt.MqttClient;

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
        private readonly dataSource: DataSource,
        private readonly notificationsGateway: NotificationsGateway,
    ) {}

    async onModuleInit() {
        // 1. Create table
        try {
            await this.dataSource.query(`
                CREATE TABLE IF NOT EXISTS sensor_audit_logs (
                    id SERIAL PRIMARY KEY,
                    sensor_id VARCHAR(255) NOT NULL,
                    event_type VARCHAR(100) NOT NULL,
                    event_data JSONB NOT NULL,
                    occurred_at TIMESTAMP NOT NULL DEFAULT NOW()
                );
            `);
            this.logger.log('Successfully checked/created sensor_audit_logs table.');
        } catch (err) {
            this.logger.error(`Failed to create sensor_audit_logs table: ${err.message}`);
        }

        // 2. Connect to MQTT for audit log mirroring
        const host = this.configService.get<string>('MQTT_HOST') ?? 'pulse-broker';
        const port = parseInt(this.configService.get<string>('MQTT_PORT') ?? '1883', 10);
        const username = 'engine';
        const password = this.configService.get<string>('MQTT_PASSWORD') ?? 'engine-dev-password';

        try {
            this.logger.log(`Connecting MQTT consumer to mqtt://${host}:${port} as ${username}...`);
            this.mqttClient = mqtt.connect(`mqtt://${host}:${port}`, {
                username,
                password,
                connectTimeout: 5000,
            });

            this.mqttClient.on('connect', () => {
                const topic = 'pulse/tenant/+/agents/+/audit';
                this.logger.log(`AgentsService MQTT consumer connected. Subscribing to ${topic}...`);
                this.mqttClient.subscribe(topic, { qos: 1 }, (err) => {
                    if (err) {
                        this.logger.error(`Failed to subscribe to MQTT topic ${topic}: ${err.message}`);
                    } else {
                        this.logger.log(`Successfully subscribed to MQTT topic ${topic}`);
                    }
                });
            });

            this.mqttClient.on('message', async (topic, message) => {
                try {
                    const parts = topic.split('/');
                    if (parts.length >= 6 && parts[0] === 'pulse' && parts[1] === 'tenant' && parts[3] === 'agents' && parts[5] === 'audit') {
                        const tenantId = parts[2];
                        const agentId = parts[4];
                        const payload = JSON.parse(message.toString());
                        
                        const eventType = payload.event || 'unknown';
                        const eventData = { ...payload };
                        delete eventData.ts;
                        delete eventData.event;

                        const sensor = await this.sensorRepo.findOne({
                            where: [
                                { serialNumber: `pulse-agent-${agentId}` },
                                { serialNumber: agentId }
                            ]
                        });
                        const dbSensorId = sensor ? sensor.serialNumber : `pulse-agent-${agentId}`;

                        await this.dataSource.query(
                            `INSERT INTO sensor_audit_logs (sensor_id, event_type, event_data, occurred_at) VALUES ($1, $2, $3, $4)`,
                            [
                                dbSensorId,
                                eventType,
                                JSON.stringify(eventData),
                                payload.ts ? new Date(payload.ts) : new Date(),
                            ]
                        );
                    }
                } catch (e) {
                    this.logger.error(`Failed to process MQTT audit message on topic ${topic}: ${e.message}`);
                }
            });

            this.mqttClient.on('error', (err) => {
                this.logger.error(`AgentsService MQTT consumer client error: ${err.message}`);
            });
        } catch (e) {
            this.logger.error(`Failed to initialize MQTT consumer in AgentsService: ${e}`);
        }
    }

    onModuleDestroy() {
        if (this.mqttClient) {
            this.mqttClient.end();
            this.logger.log('AgentsService MQTT consumer disconnected.');
        }
    }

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
        api_key: string;
        api_url: string;
        dashboard_url: string;
        config_hmac_secret: string;
        queue_encryption_key: string;
        feature_flags: {
            deception_manager: boolean;
            dns_proxy: boolean;
            file_monitoring: boolean;
            threat_intel_sync: boolean;
        };
    }> {
        const tokenHash = this.hashToken(dto.token);
        const tokenRecord = await this.tokenRepo.findOne({
            where: { tokenHash },
            relations: ['client', 'client.pricingPlan']
        });

        // 1. Validate token existence
        if (!tokenRecord) {
            this.logger.warn('Provision attempt with invalid token hash');
            throw new UnauthorizedException('Invalid provision token');
        }

        // 2. Check expiry
        if (new Date() > tokenRecord.expiresAt) {
            throw new UnauthorizedException('Provision token has expired');
        }

        // 2a. Check if token is revoked
        if (tokenRecord.revoked) {
            throw new UnauthorizedException('Provision token has been revoked');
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
        const configHmacSecret = crypto.randomBytes(32).toString('hex');
        const queueEncryptionKey = crypto.randomBytes(32).toString('hex');

        // Create a sensor row representing the unified agent
        const sensorRecord = this.sensorRepo.create({
            // Use agentId as serialNumber so it can be looked up later
            serialNumber: `pulse-agent-${agentId}`,
            hostname: 'unknown', // wizard will update via heartbeat
            sensorType: 'host_sensor',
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

        const feature_flags = tokenRecord.client
            ? this.getAgentFeatureFlags(tokenRecord.client)
            : { deception_manager: false, dns_proxy: false, file_monitoring: false, threat_intel_sync: false };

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
            api_key: tokenRecord.client?.apiKey || '',
            api_url: this.configService.get<string>('API_BASE_URL') || 'https://api.mediterasec.com',
            dashboard_url: this.configService.get<string>('FRONTEND_URL') || 'https://pulse.mediterasec.com',
            config_hmac_secret: configHmacSecret,
            queue_encryption_key: queueEncryptionKey,
            feature_flags,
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
        release_notes: string | null;
        is_mandatory: boolean;
        signature: string;
        binaries?: Array<{
            name: string;
            url: string;
            checksum: string;
        }>;
    }> {
        const config = await this.versionRepo.findOne({ where: { id: 'current' } });
        if (!config) {
            throw new NotFoundException('Agent version configuration not found');
        }

        // Retrieve sensor and client features if possible to resolve version locks
        let maxAllowedVersion = 'latest';
        const sensor = await this.sensorRepo.findOne({
            where: [
                { serialNumber: `pulse-agent-${agentId}` },
                { serialNumber: agentId }
            ]
        });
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

        const binaries = [
            {
                name: 'PulseAgent.exe',
                url: signedUrl,
                checksum: config.checksum,
            },
            {
                name: 'pulse-watchdog.exe',
                url: signedUrl ? this.generateSignedDownloadUrl(config.storagePath.replace('PulseAgent.exe', 'pulse-watchdog.exe')) : '',
                checksum: config.checksum,
            },
            {
                name: 'PulseTray.exe',
                url: signedUrl ? this.generateSignedDownloadUrl(config.storagePath.replace('PulseAgent.exe', 'PulseTray.exe')) : '',
                checksum: config.checksum,
            }
        ];
 
        const signature = updateAvailable
            ? (binaries.length > 0
                ? this.generateMultiBinaryUpdateSignature(targetVersion, binaries)
                : this.generateUpdateSignature(targetVersion, signedUrl, config.checksum))
            : '';

        return {
            update_available: updateAvailable,
            latest_version: targetVersion,
            download_url: signedUrl,
            checksum: config.checksum,
            release_notes: config.releaseNotes ?? null,
            is_mandatory: config.isMandatory ?? false,
            signature,
            binaries,
        };
    }

    private generateMultiBinaryUpdateSignature(version: string, binaries: Array<{ name: string, url: string, checksum: string }>): string {
        const privKeyHex = this.configService.get<string>('OTA_ED25519_PRIVATE_KEY') || '33e2e93746a11baa67767df91db3329ce79c89cc64a4d68c852ee335afedc25c';
        const pkcs8Hex = '302e020100300506032b657004220420' + privKeyHex;
        const key = crypto.createPrivateKey({ key: Buffer.from(pkcs8Hex, 'hex'), format: 'der', type: 'pkcs8' });
        let msg = version;
        for (const bin of binaries) {
            msg += `|${bin.name}|${bin.url}|${bin.checksum}`;
        }
        const sig = crypto.sign(null, Buffer.from(msg), key);
        return sig.toString('hex');
    }

    private generateUpdateSignature(version: string, downloadUrl: string, checksum: string): string {
        const privKeyHex = this.configService.get<string>('OTA_ED25519_PRIVATE_KEY') || '33e2e93746a11baa67767df91db3329ce79c89cc64a4d68c852ee335afedc25c';
        const pkcs8Hex = '302e020100300506032b657004220420' + privKeyHex;
        const key = crypto.createPrivateKey({ key: Buffer.from(pkcs8Hex, 'hex'), format: 'der', type: 'pkcs8' });
        const msg = `${version}|${downloadUrl}|${checksum}`;
        const sig = crypto.sign(null, Buffer.from(msg), key);
        return sig.toString('hex');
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

        const config = await this.versionRepo.findOne({ where: { id: 'current' } });
        if (!config) {
            throw new NotFoundException('Agent version configuration not found');
        }

        const agentId = sensor.serialNumber.replace('pulse-agent-', '');
        const tenantId = sensor.clientId;

        if (!sensor['settings']) sensor['settings'] = {};
        sensor['settings']['pendingUpdate'] = true;
        sensor['settings']['updateRequestedAt'] = new Date().toISOString();
        sensor['settings']['updatePushedAt']    = new Date().toISOString();
        sensor['settings']['updateRetryCount']  = 0;
        sensor['settings']['updateFailed']      = false;
        await this.sensorRepo.save(sensor);

        // Generate target signed URL
        const signedUrl = this.generateSignedDownloadUrl(config.storagePath);

        const signature = this.generateUpdateSignature(config.latestVersion, signedUrl, config.checksum);

        const payload = {
            command: 'update',
            version: config.latestVersion,
            download_url: signedUrl,
            checksum: config.checksum,
            signature,
        };

        const host = this.configService.get<string>('MQTT_HOST') ?? 'pulse-broker';
        const port = parseInt(this.configService.get<string>('MQTT_PORT') ?? '1883', 10);
        const username = 'engine';
        const password = this.configService.get<string>('MQTT_PASSWORD') ?? 'engine-dev-password';

        try {
            this.logger.log(`Connecting to Mosquitto at mqtt://${host}:${port} as ${username}...`);
            const client = mqtt.connect(`mqtt://${host}:${port}`, {
                username,
                password,
                connectTimeout: 5000,
            });

            client.on('connect', () => {
                const topic = `pulse/tenant/tenant-${tenantId}/agents/${agentId}/commands`;
                this.logger.log(`MQTT connected. Publishing command to ${topic}...`);
                client.publish(topic, JSON.stringify(payload), { qos: 1 }, (err) => {
                    if (err) {
                        this.logger.error(`MQTT publish failed: ${err.message}`);
                    } else {
                        this.logger.log(`Successfully pushed update command to topic ${topic} via MQTT.`);
                    }
                    client.end();
                });
            });

            client.on('error', (err) => {
                this.logger.error(`MQTT client connection error: ${err.message}`);
                client.end();
            });
        } catch (e) {
            this.logger.error(`Failed to publish MQTT command: ${e}`);
        }

        this.logger.log(`Update triggered for sensorId=${sensorId}`);
        return { status: 'ok', message: 'Update flag set and OTA push command sent to agent.' };
    }

    async triggerSimulation(sensorId: number, type: string): Promise<{ status: string; message: string }> {
        const sensor = await this.sensorRepo.findOne({ where: { id: sensorId } });
        if (!sensor) {
            throw new NotFoundException(`Sensor ${sensorId} not found`);
        }

        const agentId = sensor.serialNumber.replace('pulse-agent-', '');
        const tenantId = sensor.clientId;

        const payload = {
            command: 'simulate',
            type,
        };

        const host = this.configService.get<string>('MQTT_HOST') ?? '127.0.0.1';
        const port = parseInt(this.configService.get<string>('MQTT_PORT') ?? '1883', 10);
        const username = 'engine';
        const password = this.configService.get<string>('MQTT_PASSWORD') ?? 'engine-dev-password';

        try {
            this.logger.log(`Connecting to Mosquitto at mqtt://${host}:${port} as ${username}...`);
            const client = mqtt.connect(`mqtt://${host}:${port}`, {
                username,
                password,
                connectTimeout: 5000,
            });

            client.on('connect', () => {
                const topic = `pulse/tenant/tenant-${tenantId}/agents/${agentId}/commands`;
                this.logger.log(`MQTT connected. Publishing simulate command to ${topic}...`);
                client.publish(topic, JSON.stringify(payload), { qos: 1 }, (err) => {
                    if (err) {
                        this.logger.error(`MQTT publish failed: ${err.message}`);
                    } else {
                        this.logger.log(`Successfully pushed simulate command to topic ${topic} via MQTT.`);
                    }
                    client.end();
                });
            });

            client.on('error', (err) => {
                this.logger.error(`MQTT client connection error: ${err.message}`);
                client.end();
            });
        } catch (e) {
            this.logger.error(`Failed to publish MQTT simulation command: ${e}`);
        }

        this.logger.log(`Simulation of type ${type} triggered for sensorId=${sensorId}`);
        return { status: 'ok', message: `Simulation of type ${type} triggered successfully.` };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // T4.4 — VPS binary status & publish (Implemented at bottom)
    // ─────────────────────────────────────────────────────────────────────────

    async controlAgent(sensorId: number, command: string, payload?: any): Promise<{ status: string; message: string }> {
        const sensor = await this.sensorRepo.findOne({ where: { id: sensorId } });
        if (!sensor) {
            throw new NotFoundException(`Sensor ${sensorId} not found`);
        }

        const agentId = sensor.serialNumber.replace('pulse-agent-', '');
        const tenantId = sensor.clientId;

        const mqttPayload = {
            command,
            ...payload,
        };

        const host = this.configService.get<string>('MQTT_HOST') ?? '127.0.0.1';
        const port = parseInt(this.configService.get<string>('MQTT_PORT') ?? '1883', 10);
        const username = 'engine';
        const password = this.configService.get<string>('MQTT_PASSWORD') ?? 'engine-dev-password';

        try {
            this.logger.log(`Connecting to Mosquitto at mqtt://${host}:${port} as ${username}...`);
            const client = mqtt.connect(`mqtt://${host}:${port}`, {
                username,
                password,
                connectTimeout: 5000,
            });

            client.on('connect', () => {
                const topic = `pulse/tenant/tenant-${tenantId}/agents/${agentId}/commands`;
                this.logger.log(`MQTT connected. Publishing ${command} command to ${topic}...`);
                client.publish(topic, JSON.stringify(mqttPayload), { qos: 1 }, (err) => {
                    if (err) {
                        this.logger.error(`MQTT publish failed: ${err.message}`);
                    } else {
                        this.logger.log(`Successfully pushed ${command} command to topic ${topic} via MQTT.`);
                    }
                    client.end();
                });
            });

            client.on('error', (err) => {
                this.logger.error(`MQTT client connection error: ${err.message}`);
                client.end();
            });
        } catch (e) {
            this.logger.error(`Failed to publish MQTT control command: ${e}`);
        }

        this.logger.log(`Control command ${command} triggered for sensorId=${sensorId}`);
        return { status: 'ok', message: `Control command ${command} triggered successfully.` };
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
        tenantId?: string,
        ipAddress?: string,
        health?: any,
    ): Promise<any> {
        const sensor = await this.sensorRepo.findOne({ where: { serialNumber } });
        if (!sensor) {
            this.logger.warn(`Heartbeat received for unknown serial: ${serialNumber}`);
            return;
        }

        if (tenantId && String(sensor.clientId) !== String(tenantId)) {
            this.logger.warn(`Heartbeat tenant mismatch for serial ${serialNumber}: sensor clientId=${sensor.clientId} vs topic tenantId=${tenantId}`);
            return;
        }

        const client = await this.sensorRepo.manager.getRepository(Client).findOne({
            where: { id: sensor.clientId },
            relations: ['pricingPlan']
        });

        if (health) {
            const metadataRepo = this.sensorRepo.manager.getRepository(SensorMetadata);
            const metaRecord = await metadataRepo.findOne({ where: { sensorId: sensor.id } });
            const metadata = metaRecord?.metadata || {};
            metadata.health_data = health;
            if (metaRecord) {
                metaRecord.metadata = metadata;
                await metadataRepo.save(metaRecord);
            } else {
                const newMeta = metadataRepo.create({
                    sensorId: sensor.id,
                    metadata: metadata,
                });
                await metadataRepo.save(newMeta);
            }
        }

        if (client && (client.isActive === false || client.subscriptionStatus === 'suspended' || client.subscriptionStatus === 'cancelled')) {
            const targetStatus = client.subscriptionStatus === 'cancelled' ? 'decommissioned' : 'suspended';
            sensor.status = targetStatus;
            sensor.lastHeartbeatAt = new Date();
            sensor.lastSeenAt = new Date();
            if (ipAddress) {
                sensor.ipAddress = ipAddress;
            }
            await this.sensorRepo.save(sensor);

            // Send suspend command to MQTT agent
            const reason = client.subscriptionStatus === 'cancelled' ? 'cancelled' : 'suspended';
            const message = client.subscriptionStatus === 'cancelled'
                ? 'Your organization\'s subscription has been cancelled.'
                : 'Your organization\'s subscription has been suspended. Contact support@mediterasec.com.';

            await this.controlAgent(Number(sensor.id), 'suspend', { reason, message });
            return { suspended: true, reason };
        }

        if (client && client.subscriptionStatus === 'grace_period') {
            let daysRemaining = 0;
            if (client.gracePeriodEndsAt) {
                const msLeft = client.gracePeriodEndsAt.getTime() - new Date().getTime();
                daysRemaining = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
            }

            // Send grace_period warning command to MQTT agent
            await this.controlAgent(Number(sensor.id), 'grace_period', { days_remaining: daysRemaining });

            sensor.lastHeartbeatAt = new Date();
            sensor.lastSeenAt = new Date();
            sensor.status = 'active';
            if (version) {
                const oldVersion = (sensor as any).agentVersion;
                (sensor as any).agentVersion = version;
                if (sensor['settings'] && sensor['settings']['pendingUpdate'] && oldVersion && oldVersion !== version) {
                    sensor['settings']['pendingUpdate'] = false;
                    sensor['settings']['updateCompletedAt'] = new Date().toISOString();
                }
                if (oldVersion && oldVersion !== version) {
                    this.notificationsGateway.pushAgentUpdated(String(sensor.clientId), Number(sensor.id), version);
                }
            }
            if (ipAddress) {
                sensor.ipAddress = ipAddress;
            }
            await this.sensorRepo.save(sensor);

            // Sync policy/filter
            const metadataRepo = this.sensorRepo.manager.getRepository(SensorMetadata);
            const metaRecord = await metadataRepo.findOne({ where: { sensorId: sensor.id } });
            const metadata = metaRecord?.metadata || {};
            const notificationFilter = metadata.notification_filter || {
                show_critical: true,
                show_high: true,
                show_medium: false,
                show_low: false
            };
            const alertPolicy = metadata.alert_policy || {
                suppress_low: false,
                throttle_medium_batch_multiplier: 1,
                escalate_critical_immediately: true
            };
            const featureFlags = client
                ? this.getAgentFeatureFlags(client)
                : { deception_manager: false, dns_proxy: false, file_monitoring: false, threat_intel_sync: false };
            await this.controlAgent(sensor.id, 'config_sync', {
                alert_policy: alertPolicy,
                notification_filter: notificationFilter,
                feature_flags: featureFlags
            });

            return { status: 'ok', gracePeriod: true, daysRemaining };
        }

        sensor.lastHeartbeatAt = new Date();
        sensor.lastSeenAt = new Date();
        sensor.status = 'active';
        if (version) {
            const oldVersion = (sensor as any).agentVersion;
            (sensor as any).agentVersion = version;

            // Check if there was a pending update and the agent has successfully applied the update
            if (sensor['settings'] && sensor['settings']['pendingUpdate'] && oldVersion && oldVersion !== version) {
                sensor['settings']['pendingUpdate'] = false;
                sensor['settings']['updateCompletedAt'] = new Date().toISOString();
                this.logger.log(`Sensor ${serialNumber} successfully updated from ${oldVersion} to ${version}. Clearing pendingUpdate badge.`);
            }
            if (oldVersion && oldVersion !== version) {
                this.notificationsGateway.pushAgentUpdated(String(sensor.clientId), Number(sensor.id), version);
            }
        }
        if (ipAddress) {
            sensor.ipAddress = ipAddress;
        }
        await this.sensorRepo.save(sensor);

        // Sync policy/filter
        const metadataRepo = this.sensorRepo.manager.getRepository(SensorMetadata);
        const metaRecord = await metadataRepo.findOne({ where: { sensorId: sensor.id } });
        const metadata = metaRecord?.metadata || {};
        const notificationFilter = metadata.notification_filter || {
            show_critical: true,
            show_high: true,
            show_medium: false,
            show_low: false
        };
        const alertPolicy = metadata.alert_policy || {
            suppress_low: false,
            throttle_medium_batch_multiplier: 1,
            escalate_critical_immediately: true
        };
        const featureFlags = client
            ? this.getAgentFeatureFlags(client)
            : { deception_manager: false, dns_proxy: false, file_monitoring: false, threat_intel_sync: false };
        await this.controlAgent(sensor.id, 'config_sync', {
            alert_policy: alertPolicy,
            notification_filter: notificationFilter,
            feature_flags: featureFlags
        });

        return { status: 'ok' };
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

        // Mock / Dev agent username fallback
        if (username === 'sensor-user') {
            return password === 'sensor-password';
        }

        // 2. Query SensorMetadata JSONB for the username and password match
        try {
            const metadataRepo = this.sensorRepo.manager.getRepository(SensorMetadata);
            const metadataRecord = await metadataRepo.createQueryBuilder('sm')
                .leftJoinAndSelect('sm.sensor', 'sensor')
                .where("sm.metadata->>'mqtt_username' = :username", { username })
                .getOne();

            if (!metadataRecord || !metadataRecord.sensor || metadataRecord.sensor.status === 'decommissioned' || metadataRecord.sensor.deletedAt) {
                this.logger.warn(`MQTT Auth: Active sensor not found for user: ${username}`);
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
            if (topic.startsWith('pulse/tenant/') || topic.startsWith('vetraguard/tenant/')) {
                return true;
            }
            return false;
        }

        // 3. Resolve agent ID and tenant ID to check tenant-scoped topics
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
            const tenantId = sensor.clientId;

            // Multi-tenant topics (under new scheme)
            const expectedHeartbeatPulse = `pulse/tenant/tenant-${tenantId}/agents/${agentId}/heartbeat`;
            const expectedStatusPulse = `pulse/tenant/tenant-${tenantId}/agents/${agentId}/status`;
            const expectedCommandsPulse = `pulse/tenant/tenant-${tenantId}/agents/${agentId}/commands`;
            const expectedAlertsPulse = `pulse/tenant/tenant-${tenantId}/agents/${agentId}/alerts`;
            const expectedAuditPulse = `pulse/tenant/tenant-${tenantId}/agents/${agentId}/audit`;

            const expectedTelemetryHost = `pulse/tenant/tenant-${tenantId}/telemetry/host`;
            const expectedTelemetryNet = `pulse/tenant/tenant-${tenantId}/telemetry/network`;

            // Support VetraGuard prefix as fallback
            const expectedHeartbeatVetra = `vetraguard/tenant/tenant-${tenantId}/agents/${agentId}/heartbeat`;
            const expectedStatusVetra = `vetraguard/tenant/tenant-${tenantId}/agents/${agentId}/status`;
            const expectedCommandsVetra = `vetraguard/tenant/tenant-${tenantId}/agents/${agentId}/commands`;
            const expectedAlertsVetra = `vetraguard/tenant/tenant-${tenantId}/agents/${agentId}/alerts`;
            const expectedAuditVetra = `vetraguard/tenant/tenant-${tenantId}/agents/${agentId}/audit`;

            const expectedTelemetryHostVetra = `vetraguard/tenant/tenant-${tenantId}/telemetry/host`;
            const expectedTelemetryNetVetra = `vetraguard/tenant/tenant-${tenantId}/telemetry/network`;

            if (topic === expectedHeartbeatPulse || topic === expectedStatusPulse || topic === expectedAuditPulse ||
                topic === expectedHeartbeatVetra || topic === expectedStatusVetra || topic === expectedAuditVetra) {
                return acc === 2; // Write-only
            }
            if (topic === expectedCommandsPulse || topic === expectedCommandsVetra ||
                topic === expectedAlertsPulse || topic === expectedAlertsVetra) {
                return acc === 1; // Read-only
            }
            if (topic === expectedTelemetryHost || topic === expectedTelemetryNet ||
                topic === expectedTelemetryHostVetra || topic === expectedTelemetryNetVetra) {
                return acc === 2; // Write-only
            }

            this.logger.warn(`MQTT ACL: Denied access for user ${username} to topic ${topic} (Tenant: ${tenantId}, Agent: ${agentId})`);
            return false;
        } catch (e) {
            this.logger.error(`Failed to verify MQTT ACL: ${e}`);
            return false;
        }
    }

    async getVpsStatus(): Promise<any> {
        let baseDir = this.configService.get<string>('PULSE_BINARY_DIR') ?? path.join(process.cwd(), 'dist-binaries');
        if (process.platform === 'linux') {
            const containerDefaultDir = '/tmp/dist-binaries';
            if (fs.existsSync(containerDefaultDir)) {
                baseDir = containerDefaultDir;
            }
        }

        const agentExe = path.join(baseDir, 'PulseAgent.exe');
        let exists = false;
        let size = 0;
        let modifiedAt: Date | null = null;
        let checksum = '';

        if (fs.existsSync(agentExe)) {
            exists = true;
            const stats = fs.statSync(agentExe);
            size = stats.size;
            modifiedAt = stats.mtime;

            // Calculate SHA-256 checksum of the file
            const fileBuffer = fs.readFileSync(agentExe);
            const hashSum = crypto.createHash('sha256');
            hashSum.update(fileBuffer);
            checksum = hashSum.digest('hex');
        }

        // Get database configuration
        const config = await this.versionRepo.findOne({ where: { id: 'current' } });

        // Check if there is a version.txt file in the folder to read the target version
        const versionFile = path.join(baseDir, 'version.txt');
        let folderVersion = '1.1.0'; // Default fallback
        if (fs.existsSync(versionFile)) {
            try {
                folderVersion = fs.readFileSync(versionFile, 'utf8').trim();
            } catch (e) {
                this.logger.warn(`Failed to read version.txt: ${e.message}`);
            }
        }

        const activeChecksum = config ? config.checksum.replace('sha256:', '') : '';
        const differs = exists && activeChecksum !== checksum;

        return {
            exists,
            baseDir,
            size,
            modifiedAt,
            checksum: exists ? `sha256:${checksum}` : '',
            folderVersion,
            activeRelease: config ? {
                version: config.latestVersion,
                storagePath: config.storagePath,
                checksum: config.checksum,
                updatedAt: config.updatedAt,
                releaseNotes: config.releaseNotes ?? null,
                isMandatory: config.isMandatory ?? false,
            } : null,
            differs,
        };
    }

    async publishVpsUpdate(version: string, releaseNotes?: string, isMandatory?: boolean): Promise<any> {
        let baseDir = this.configService.get<string>('PULSE_BINARY_DIR') ?? path.join(process.cwd(), 'dist-binaries');
        if (process.platform === 'linux') {
            const containerDefaultDir = '/tmp/dist-binaries';
            if (fs.existsSync(containerDefaultDir)) {
                baseDir = containerDefaultDir;
            }
        }

        const agentExe = path.join(baseDir, 'PulseAgent.exe');
        if (!fs.existsSync(agentExe)) {
            throw new NotFoundException('PulseAgent.exe not found in VPS binaries folder.');
        }

        // Calculate checksum
        const fileBuffer = fs.readFileSync(agentExe);
        const hashSum = crypto.createHash('sha256');
        hashSum.update(fileBuffer);
        const checksum = 'sha256:' + hashSum.digest('hex');

        const storagePath = 'PulseAgent.exe';

        let config = await this.versionRepo.findOne({ where: { id: 'current' } });
        if (!config) {
            config = this.versionRepo.create({ id: 'current' });
        }

        if (!semver.valid(version)) {
            throw new BadRequestException(`Invalid semver version: ${version}`);
        }

        config.latestVersion = version;
        config.storagePath = storagePath;
        config.checksum = checksum;
        if (releaseNotes !== undefined) config.releaseNotes = releaseNotes;
        if (isMandatory !== undefined) config.isMandatory = isMandatory;
        config.updatedAt = new Date();

        await this.versionRepo.save(config);

        // Also, write a version.txt file in the binaries folder to persist this version alongside the binary!
        try {
            fs.writeFileSync(path.join(baseDir, 'version.txt'), version, 'utf8');
        } catch (e) {
            this.logger.warn(`Failed to write version.txt: ${e.message}`);
        }

        this.logger.log(`Published new agent version ${version} from VPS folder with checksum ${checksum}`);
        return {
            status: 'ok',
            message: `Successfully published version ${version} from VPS.`,
            config,
        };
    }

    async deregister(agentId: string, clientId?: string): Promise<any> {
        let serialNumber = agentId;
        if (!serialNumber.startsWith('pulse-agent-')) {
            serialNumber = `pulse-agent-${agentId}`;
        }

        const sensor = await this.sensorRepo.findOne({
            where: { serialNumber }
        });

        if (!sensor) {
            throw new NotFoundException(`Sensor with serial number ${serialNumber} not found`);
        }

        if (clientId && sensor.clientId !== String(clientId)) {
            throw new UnauthorizedException('Sensor does not belong to client');
        }

        sensor.status = 'decommissioned';
        sensor.deletedAt = new Date();
        await this.sensorRepo.save(sensor);

        this.logger.log(`Sensor deregistered/decommissioned: ${serialNumber}`);
        return { status: 'ok', message: 'Sensor deregistered successfully' };
    }

    async setNotificationFilter(
        agentId: string,
        filter: { show_critical: boolean; show_high: boolean; show_medium: boolean; show_low: boolean },
        clientId?: string
    ) {
        const sensor = await this.sensorRepo.findOne({
            where: [
                { serialNumber: `pulse-agent-${agentId}` },
                { serialNumber: agentId }
            ]
        });
        if (!sensor) {
            throw new NotFoundException(`Sensor/Agent ${agentId} not found`);
        }

        if (clientId && String(sensor.clientId) !== String(clientId)) {
            throw new ForbiddenException('You do not have permission to modify this sensor');
        }

        const metadataRepo = this.sensorRepo.manager.getRepository(SensorMetadata);
        let metaRecord = await metadataRepo.findOne({ where: { sensorId: sensor.id } });
        if (!metaRecord) {
            metaRecord = metadataRepo.create({
                sensorId: sensor.id,
                metadata: {}
            });
        }

        metaRecord.metadata = {
            ...(metaRecord.metadata || {}),
            notification_filter: filter
        };

        await metadataRepo.save(metaRecord);

        // Sync with agent immediately via MQTT command
        await this.controlAgent(sensor.id, 'set_notification_filter', {
            show_critical: filter.show_critical,
            show_high: filter.show_high,
            show_medium: filter.show_medium,
            show_low: filter.show_low
        });

        return { success: true };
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
        const expiresAt = Math.floor(Date.now() / 1000) + 86400; // 24 hours — OTA binary URLs need a long window for slow networks and retry
        const payload = `${storagePath}:${expiresAt}`;
        const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
        const baseUrl = this.configService.get<string>('API_BASE_URL') ?? 'https://api.mediterasec.com';
        return `${baseUrl}/api/v1/download/agent?path=${encodeURIComponent(storagePath)}&exp=${expiresAt}&sig=${signature}`;
    }

    async generateDashboardLink(
        clientId: string,
        clientSlug: string,
        agentId: string,
        alertId?: number,
    ): Promise<{ url: string }> {
        const client = await this.sensorRepo.manager.getRepository(Client).findOne({
            where: { id: clientId },
            relations: ['users']
        });
        if (!client) {
            throw new NotFoundException('Client not found');
        }

        const userEmail = client.contactEmail || (client.users && client.users.length > 0 ? client.users[0].email : `admin@${clientSlug || 'company'}.com`);
        const payload = {
            sub: userEmail,
            email: userEmail,
            clientId: client.id,
            clientName: client.name,
            roles: ['admin'],
            permissions: ['telemetry.read', 'alerts.read'],
            agentId,
        };

        const secret = this.configService.get<string>('JWT_SECRET') || 'secretKey';
        const token = jwt.sign(payload, secret, { expiresIn: '5m' });

        const dashboardBase = this.configService.get<string>('FRONTEND_URL') || 'https://pulse.mediterasec.com';
        let url = `${dashboardBase}/login?token=${encodeURIComponent(token)}`;
        if (alertId) {
            url += `&redirect=${encodeURIComponent(`/alerts?alertId=${alertId}`)}`;
        }

        this.logger.log(`Generated SSO dashboard link for agent ${agentId} under client ${client.name}`);
        return { url };
    }

    async rotateCredentials(agentId: string, clientId: number): Promise<{ mqtt_username: string; mqtt_password: string }> {
        const sensor = await this.sensorRepo.findOne({
            where: [
                { serialNumber: `pulse-agent-${agentId}`, clientId: String(clientId) },
                { serialNumber: agentId, clientId: String(clientId) }
            ]
        });
        if (!sensor) {
            throw new NotFoundException(`Sensor ${agentId} not found under this client`);
        }

        // 2. Load and update sensor metadata
        const metadataRepo = this.sensorRepo.manager.getRepository(SensorMetadata);
        let metadataRecord = await metadataRepo.findOne({
            where: { sensorId: sensor.id }
        });
        if (!metadataRecord) {
            metadataRecord = metadataRepo.create({
                sensorId: sensor.id,
                metadata: {}
            });
        }

        const meta = metadataRecord.metadata || {};
        const mqttUsername = meta.mqtt_username || `agent_${agentId.replace(/-/g, '').slice(0, 16)}`;
        const mqttPassword = crypto.randomBytes(24).toString('hex');

        metadataRecord.metadata = {
            ...meta,
            mqtt_username: mqttUsername,
            mqtt_password: mqttPassword,
            credential_last_rotated: new Date().toISOString()
        };

        await metadataRepo.save(metadataRecord);
        this.logger.log(`MQTT credentials rotated for agentId=${agentId}, username=${mqttUsername}`);

        return {
            mqtt_username: mqttUsername,
            mqtt_password: mqttPassword
        };
    }

    getAgentFeatureFlags(client: Client): {
        deception_manager: boolean;
        dns_proxy: boolean;
        file_monitoring: boolean;
        threat_intel_sync: boolean;
    } {
        const plan = client.subscriptionPlan?.toLowerCase() || 'starter';
        const overrides = client.customPlanOverrides || {};

        let deception_manager = false;
        let dns_proxy = false;
        let file_monitoring = false;
        let threat_intel_sync = false;

        if (plan === 'enterprise') {
            deception_manager = true;
            dns_proxy = true;
            file_monitoring = true;
            threat_intel_sync = true;
        } else if (plan === 'business' || plan === 'premium' || plan === 'pro' || plan === 'professional') {
            deception_manager = true;
            dns_proxy = true;
            file_monitoring = true;
            threat_intel_sync = false;
        }

        // Apply overrides if explicitly defined
        if (overrides.deception_manager !== undefined) deception_manager = !!overrides.deception_manager;
        if (overrides.dns_proxy !== undefined) dns_proxy = !!overrides.dns_proxy;
        if (overrides.file_monitoring !== undefined) file_monitoring = !!overrides.file_monitoring;
        if (overrides.threat_intel_sync !== undefined) threat_intel_sync = !!overrides.threat_intel_sync;

        return {
            deception_manager,
            dns_proxy,
            file_monitoring,
            threat_intel_sync,
        };
    }

    async getAgentConfig(agentId: string, clientId: string) {
        const sensor = await this.sensorRepo.findOne({
            where: [
                { serialNumber: `pulse-agent-${agentId}` },
                { serialNumber: agentId }
            ]
        });
        if (!sensor) {
            throw new NotFoundException(`Sensor/Agent ${agentId} not found`);
        }

        if (clientId !== null && String(sensor.clientId) !== String(clientId)) {
            throw new ForbiddenException('You do not have permission to view this sensor config');
        }

        const overrides = sensor.configOverrides || {};
        return this.deepMerge(DEFAULT_AGENT_CONFIG, overrides);
    }

    async updateAgentConfig(agentId: string, overrides: any, clientId: string, userId: string) {
        const sensor = await this.sensorRepo.findOne({
            where: [
                { serialNumber: `pulse-agent-${agentId}` },
                { serialNumber: agentId }
            ]
        });
        if (!sensor) {
            throw new NotFoundException(`Sensor/Agent ${agentId} not found`);
        }

        if (clientId !== null && String(sensor.clientId) !== String(clientId)) {
            throw new ForbiddenException('You do not have permission to modify this sensor config');
        }

        this.validateConfigOverrides(overrides);

        sensor.configOverrides = overrides;
        await this.sensorRepo.save(sensor);

        // Sync with agent immediately via MQTT command
        await this.controlAgent(sensor.id, 'config_sync', overrides);

        const effective = this.deepMerge(DEFAULT_AGENT_CONFIG, overrides);
        return { success: true, effectiveConfig: effective };
    }

    async proposeAgentConfig(agentId: string, proposed: any, clientId: string, userId: string) {
        const sensor = await this.sensorRepo.findOne({
            where: [
                { serialNumber: `pulse-agent-${agentId}` },
                { serialNumber: agentId }
            ]
        });
        if (!sensor) {
            throw new NotFoundException(`Sensor/Agent ${agentId} not found`);
        }

        if (clientId !== null && String(sensor.clientId) !== String(clientId)) {
            throw new ForbiddenException('You do not have permission to propose config changes for this sensor');
        }

        this.validateConfigOverrides(proposed);

        sensor.proposedConfig = proposed;
        await this.sensorRepo.save(sensor);

        return { success: true, proposedConfig: proposed };
    }

    async getProposedAgentConfig(agentId: string, clientId: string) {
        const sensor = await this.sensorRepo.findOne({
            where: [
                { serialNumber: `pulse-agent-${agentId}` },
                { serialNumber: agentId }
            ]
        });
        if (!sensor) {
            throw new NotFoundException(`Sensor/Agent ${agentId} not found`);
        }

        if (clientId !== null && String(sensor.clientId) !== String(clientId)) {
            throw new ForbiddenException('You do not have permission to view proposed config changes');
        }

        return sensor.proposedConfig || null;
    }

    async approveAgentConfig(agentId: string, clientId: string, userId: string) {
        const sensor = await this.sensorRepo.findOne({
            where: [
                { serialNumber: `pulse-agent-${agentId}` },
                { serialNumber: agentId }
            ]
        });
        if (!sensor) {
            throw new NotFoundException(`Sensor/Agent ${agentId} not found`);
        }

        if (clientId !== null && String(sensor.clientId) !== String(clientId)) {
            throw new ForbiddenException('You do not have permission to approve config changes');
        }

        if (!sensor.proposedConfig) {
            throw new BadRequestException('No pending proposed configuration found for this agent');
        }

        sensor.configOverrides = sensor.proposedConfig;
        sensor.proposedConfig = null;
        await this.sensorRepo.save(sensor);

        // Sync with agent immediately via MQTT command
        await this.controlAgent(sensor.id, 'config_sync', sensor.configOverrides);

        return { success: true, configOverrides: sensor.configOverrides };
    }

    async getAgentUpdateStatus(agentId: string, clientId: string) {
        const sensor = await this.sensorRepo.findOne({
            where: [
                { serialNumber: `pulse-agent-${agentId}` },
                { serialNumber: agentId }
            ]
        });
        if (!sensor) {
            throw new NotFoundException(`Sensor/Agent ${agentId} not found`);
        }
        if (clientId !== null && String(sensor.clientId) !== String(clientId)) {
            throw new ForbiddenException('You do not have permission to view update status for this sensor');
        }
        const currentVersion = sensor.agentVersion || '1.0.0';
        return this.checkForUpdate(agentId, currentVersion);
    }

    private deepMerge(target: any, source: any): any {
        const result = { ...target };
        for (const key of Object.keys(source)) {
            if (source[key] instanceof Object && key in target) {
                result[key] = this.deepMerge(target[key], source[key]);
            } else {
                result[key] = source[key];
            }
        }
        return result;
    }

    private validateConfigOverrides(overrides: any) {
        if (!overrides || typeof overrides !== 'object') {
            throw new BadRequestException('Invalid overrides structure');
        }
        if (overrides.runtime?.heartbeat_interval_seconds !== undefined) {
            const h = overrides.runtime.heartbeat_interval_seconds;
            if (typeof h !== 'number' || h < 5 || h > 3600) {
                throw new BadRequestException('heartbeat_interval_seconds must be a number between 5 and 3600');
            }
        }
        if (overrides.batching?.interval_seconds !== undefined) {
            const b = overrides.batching.interval_seconds;
            if (typeof b !== 'number' || b < 1 || b > 3600) {
                throw new BadRequestException('batching.interval_seconds must be a number between 1 and 3600');
            }
        }
    }
}

export const DEFAULT_AGENT_CONFIG = {
    mqtt: {
        broker_host: 'mqtt.mediterasec.com',
        broker_port: 8883,
        tls: true,
        qos: 1,
        keep_alive_seconds: 60,
        reconnect_interval_seconds: 5,
    },
    batching: {
        interval_seconds: 30,
        max_events_per_batch: 1000,
    },
    compression: {
        enabled: true,
        level: 6,
    },
    host_collectors: {
        process_monitoring: {
            enabled: true,
        },
        file_monitoring: {
            enabled: true,
            monitored_directories: [
                'C:\\Windows\\System32\\drivers',
                'C:\\Windows\\System32\\config',
                'C:\\ProgramData',
                'C:\\Users\\Public',
            ],
            exclude_patterns: [
                '*.tmp', '*.log', '*~', '*.evtx', '*.etl', '*.dat', '*.chk', '*.vhdx', '*.pb',
                'rtbackup', 'winevt', 'wbem', 'sru', 'antigravity', 'AppData\\Local\\Temp',
                'AppData\\Local\\Google', 'System32\\LogFiles', 'System32\\spool', 'System32\\catroot',
                'System32\\config\\systemprofile', 'index-dir'
            ],
            max_pending_events: 10000,
        },
        network_monitoring: {
            enabled: true,
            polling_interval_seconds: 5,
            max_pending_events: 10000,
        },
    },
    network_analyzers: {
        dns_collector: {
            enabled: true,
        },
        tcp_analyzer: {
            enabled: true,
            polling_interval_seconds: 5,
        },
        udp_analyzer: {
            enabled: true,
            polling_interval_seconds: 5,
            max_pending_events: 10000,
        },
    },
    logging: {
        level: 'WARNING',
        log_to_file: true,
        log_file_path: 'C:\\ProgramData\\MediteraSec\\Pulse\\logs\\agent.log',
        max_file_size_mb: 10,
        max_files: 5,
    },
    alert_policy: {
        suppress_low: false,
        throttle_medium_batch_multiplier: 1,
        escalate_critical_immediately: true,
    },
    feature_flags: {
        deception_manager: true,
        dns_proxy: true,
        file_monitoring: true,
        threat_intel_sync: true,
        deception_auto_respond: false,
    },
    runtime: {
        heartbeat_interval_seconds: 15,
    },
};
