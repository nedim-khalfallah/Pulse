import {
    Controller,
    Post,
    Get,
    Body,
    Query,
    Param,
    ParseIntPipe,
    UseGuards,
    Logger,
    HttpCode,
    HttpStatus,
    Ip,
    Headers,
    UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';

import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiBearerAuth,
    ApiQuery,
    ApiParam,
} from '@nestjs/swagger';
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import { AgentsService } from './agents.service';
import { ProvisionAgentDto } from './dto/provision-agent.dto';
import { UpdateCheckQueryDto } from './dto/update-check-query.dto';
import { GenerateTokenDto } from './dto/generate-token.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../auth/guards/super-admin.guard';
import { SensorsService } from '../sensors/sensors.service';
import { SensorType } from '../sensors/dto/register-sensor.dto';

@ApiTags('agents')
@Controller('agents')
@ApiBearerAuth()
export class AgentsController {
    private readonly logger = new Logger(AgentsController.name);

    constructor(
        private readonly agentsService: AgentsService,
        private readonly sensorsService: SensorsService
    ) {}

    // ─────────────────────────────────────────────────────────────────────────
    // T0.4 — POST /api/agents/provision
    // Provision endpoint (throttling skipped for development/testing onboarding)
    // ─────────────────────────────────────────────────────────────────────────

    @Post('provision')
    @SkipThrottle()
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Exchange a provision token for per-agent MQTT credentials' })
    @ApiResponse({
        status: 200,
        description: 'Agent provisioned successfully. Returns MQTT config.',
        schema: {
            example: {
                agent_id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
                tenant_id: '42',
                mqtt_host: 'mqtt.mediterasec.com',
                mqtt_port: 443,
                mqtt_username: 'agent_abcdef1234567890',
                mqtt_password: 'hex_password_here',
                mqtt_tls: true,
            },
        },
    })
    @ApiResponse({ status: 401, description: 'Invalid, expired, or already-used token' })
    async provision(@Body() dto: any, @Ip() ip: string, @Headers('host') host?: string) {
        this.logger.log(`Provision request from host: ${host}, IP: ${ip} for hostname: ${dto.hostname} (Existing ID: ${dto.existing_agent_id})`);
        
        // Mock implementation for local dev
        if (dto.token?.startsWith('TOKEN-')) {
            const parts = dto.token.split('-');
            let clientId = parts[1] || '1';
            if (isNaN(Number(clientId))) {
                clientId = '1';
            }
            const hostname = dto.hostname || `Pulse-Agent-${Math.random().toString(36).substring(2, 6)}`;
            
            // Try to find existing sensor by ID or Hostname
            let existing: any = null;
            
            if (dto.existing_agent_id) {
                const sensors = await this.sensorsService.findAll(clientId);
                existing = sensors.find(s => s.serialNumber === dto.existing_agent_id);
            }
            
            if (!existing) {
                const sensors = await this.sensorsService.findAll(clientId);
                // Try fuzzy match on hostname (ignoring casing)
                existing = sensors.find(s => s.hostname.toLowerCase() === hostname.toLowerCase());
            }

            let agentId: string;
            let mqttUsername: string;
            let mqttPassword: string;

            if (existing) {
                this.logger.log(`Found existing sensor record: ${existing.hostname} (ID: ${existing.id}). Reusing identity.`);
                agentId = existing.serialNumber;
                
                const existingMeta = existing.metadata?.metadata || {};
                mqttUsername = existingMeta.mqtt_username || `agent_${agentId.replace(/-/g, '').slice(0, 16)}`;
                mqttPassword = existingMeta.mqtt_password || crypto.randomBytes(24).toString('hex');

                await this.sensorsService.register(clientId, {
                    hostname: hostname, // Update to current hostname if it changed
                    sensorType: SensorType.HOST_SENSOR,
                    softwareVersion: '1.0.0',
                    serialNumber: agentId,
                    ipAddress: ip,
                    metadata: { 
                        os_version: dto.os_version,
                        lastProvisioned: new Date().toISOString(),
                        provisionedFromIp: ip,
                        mqtt_username: mqttUsername,
                        mqtt_password: mqttPassword
                    }
                });
            } else {
                this.logger.log(`No existing sensor found for ${hostname}. Creating new identity.`);
                agentId = 'agent-' + Math.random().toString(36).substring(2, 10);
                mqttUsername = `agent_${agentId.replace(/-/g, '').slice(0, 16)}`;
                mqttPassword = crypto.randomBytes(24).toString('hex');

                await this.sensorsService.register(clientId, {
                    hostname: hostname,
                    sensorType: SensorType.HOST_SENSOR,
                    softwareVersion: '1.0.0',
                    serialNumber: agentId,
                    ipAddress: ip,
                    metadata: { 
                        description: 'Auto-provisioned Pulse Agent',
                        os_version: dto.os_version,
                        provisionedAt: new Date().toISOString(),
                        mqtt_username: mqttUsername,
                        mqtt_password: mqttPassword
                    }
                });
            }

            const isLocal = ip === '127.0.0.1' || ip === '::1' || ip.includes('localhost') || ip.includes('::ffff:127.0.0.1') || host?.includes('localhost') || host?.includes('127.0.0.1') || host?.includes('3001');
            const mqttHost = isLocal ? '127.0.0.1' : 'pulse.mediterasec.com';
            const mqttPort = isLocal ? 1883 : 8883;
            const mqttTls = !isLocal;

            return {
                agent_id: agentId,
                tenant_id: `tenant-${clientId}`,
                mqtt_host: mqttHost,
                mqtt_port: mqttPort,
                mqtt_username: mqttUsername,
                mqtt_password: mqttPassword,
                mqtt_tls: mqttTls
            };
        }

        return this.agentsService.provision(dto);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // T0.5 — GET /api/agents/update-check
    // ─────────────────────────────────────────────────────────────────────────

    @Get('update-check')
    @SkipThrottle()
    @ApiOperation({ summary: 'Check if a newer agent version is available' })
    @ApiQuery({ name: 'agent_id', required: true, description: 'Agent UUID from provisioning' })
    @ApiQuery({ name: 'current_version', required: true, description: 'Installed version (semver)' })
    @ApiResponse({
        status: 200,
        schema: {
            example: {
                update_available: true,
                latest_version: '1.1.0',
                download_url: 'https://api.mediterasec.com/download/agent?path=...&exp=...&sig=...',
                checksum: 'sha256:abcdef...',
            },
        },
    })
    async updateCheck(@Query() query: UpdateCheckQueryDto) {
        return this.agentsService.checkForUpdate(query.agent_id, query.current_version);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // T0.8 — Super Admin: generate provision token for a tenant
    // ─────────────────────────────────────────────────────────────────────────

    @Post('provision-tokens')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: '[Super Admin] Generate a provision token for a tenant' })
    @ApiResponse({
        status: 201,
        description: 'Plaintext token returned once — store it securely before leaving this page.',
        schema: {
            example: {
                token: 'abcdef1234567890abcdef1234567890abcdef1234567890',
                expiresAt: '2026-05-18T16:30:00.000Z',
            },
        },
    })
    async generateToken(@Body() dto: GenerateTokenDto) {
        return this.agentsService.generateToken(dto);
    }

    @Get('provision-tokens')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: '[Super Admin] List provision tokens for a tenant' })
    @ApiQuery({ name: 'clientId', required: true })
    async listTokens(@Query('clientId') clientId: string) {
        return this.agentsService.listTokensForClient(clientId);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // T4.4 — VPS Agent Binary Updates Control Panel
    // ─────────────────────────────────────────────────────────────────────────

    @Get('vps-status')
    @UseGuards(JwtAuthGuard)
    @ApiOperation({ summary: 'Get VPS agent binary compilation status' })
    async getVpsStatus() {
        return this.agentsService.getVpsStatus();
    }

    @Post('publish-vps-update')
    @UseGuards(JwtAuthGuard)
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Publish new compiled agent version from VPS' })
    async publishVpsUpdate(@Body() body: { version: string }) {
        return this.agentsService.publishVpsUpdate(body.version);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Mosquitto Go Auth - Dynamic Webhook Authentication (Pattern 1)
    // ─────────────────────────────────────────────────────────────────────────

    @Post('mqtt/getuser')
    @SkipThrottle()
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Mosquitto Go Auth: Authenticate MQTT user' })
    async mqttGetUser(@Body() body: any) {
        const username = body.username;
        const password = body.password;

        const isOk = await this.agentsService.verifyMqttCredentials(username, password);
        if (isOk) {
            return { ok: true };
        } else {
            throw new UnauthorizedException('Invalid credentials');
        }
    }

    @Post('mqtt/superuser')
    @SkipThrottle()
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Mosquitto Go Auth: Check if superuser' })
    async mqttSuperuser(@Body() body: any) {
        const username = body.username;
        
        const isSuper = username === 'engine';
        if (isSuper) {
            return { ok: true };
        } else {
            // Returns 200 with ok: false to indicate not a superuser (no need to throw 401)
            return { ok: false };
        }
    }

    @Post('mqtt/acl')
    @SkipThrottle()
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Mosquitto Go Auth: Check ACL authorization' })
    async mqttAcl(@Body() body: any) {
        const username = body.username;
        const topic = body.topic;
        const clientid = body.clientid;
        const acc = Number(body.acc); // 1 = read/sub, 2 = write/pub

        const isAllowed = await this.agentsService.checkMqttAcl(username, topic, clientid, acc);
        if (isAllowed) {
            return { ok: true };
        } else {
            throw new UnauthorizedException('ACL denied');
        }
    }
}
