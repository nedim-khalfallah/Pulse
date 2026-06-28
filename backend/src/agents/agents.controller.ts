import {
    Controller,
    Post,
    Get,
    Patch,
    Delete,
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
    Request,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiBearerAuth,
    ApiQuery,
    ApiParam,
    ApiHeader,
} from '@nestjs/swagger';
import { ApiKeyGuard } from '../auth/guards/api-key.guard';
import { Client } from '../clients/entities/client.entity';
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import { AgentsService } from './agents.service';
import { ProvisionAgentDto } from './dto/provision-agent.dto';
import { UpdateCheckQueryDto } from './dto/update-check-query.dto';
import { GenerateTokenDto } from './dto/generate-token.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { JwtOrApiKeyGuard } from '../auth/guards/jwt-or-api-key.guard';
import { SuperAdminGuard } from '../auth/guards/super-admin.guard';
import { SensorsService } from '../sensors/sensors.service';
import { SensorType } from '../sensors/dto/register-sensor.dto';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@ApiTags('agents')
@Controller('agents')
@ApiBearerAuth()
export class AgentsController {
    private readonly logger = new Logger(AgentsController.name);

    constructor(
        private readonly agentsService: AgentsService,
        private readonly sensorsService: SensorsService,
        private readonly configService: ConfigService,
    ) {}

    // ─────────────────────────────────────────────────────────────────────────
    // T0.4 — POST /api/agents/provision
    // Provision endpoint (throttling skipped for development/testing onboarding)
    // ─────────────────────────────────────────────────────────────────────────

    @Post('provision')
    @Throttle({
        short: { limit: 3, ttl: 1000 },     // 3 per second
        medium: { limit: 5, ttl: 60000 },   // 5 per minute
        long: { limit: 20, ttl: 3600000 },  // 20 per hour
    })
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
        if (process.env.NODE_ENV !== 'production' && dto.token?.startsWith('TOKEN-')) {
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

            const clientRepo = this.sensorsService.sensorRepo.manager.getRepository(Client);
            const client = await clientRepo.findOne({
                where: { id: clientId }
            });
            const apiKey = client?.apiKey || 'mock-api-key-here';
            const apiUrl = this.configService.get<string>('API_BASE_URL') || 'https://api.mediterasec.com';
            const dashboardUrl = this.configService.get<string>('FRONTEND_URL') || 'https://pulse.mediterasec.com';
            const mqttHost = this.configService.get<string>('MQTT_PUBLIC_HOST') ?? 
                             this.configService.get<string>('SERVER_DOMAIN') ?? 
                             'api.mediterasec.com';
            const mqttPort = this.configService.get<number>('MQTT_PUBLIC_PORT') ?? 8883;
            const mqttTls = true;

            return {
                agent_id: agentId,
                tenant_id: `tenant-${clientId}`,
                mqtt_host: mqttHost,
                mqtt_port: mqttPort,
                mqtt_username: mqttUsername,
                mqtt_password: mqttPassword,
                mqtt_tls: mqttTls,
                api_key: apiKey,
                api_url: apiUrl,
                dashboard_url: dashboardUrl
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

    @Post('provision-tokens/my-tenant')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'super_admin')
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Generate a provision token for the current tenant' })
    async generateTokenForMyTenant(@Request() req: any) {
        const clientId = req.user.clientId;
        const targetClientId = clientId ? String(clientId) : '1';
        return this.agentsService.generateToken({ clientId: targetClientId });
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
    async publishVpsUpdate(@Body() body: { version: string; releaseNotes?: string; isMandatory?: boolean }) {
        return this.agentsService.publishVpsUpdate(body.version, body.releaseNotes, body.isMandatory);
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

    @Delete(':agentId/deregister')
    @SkipThrottle()
    @UseGuards(ApiKeyGuard)
    @ApiHeader({ name: 'X-API-Key', required: true, description: 'Client API key for sensor authentication' })
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Deregister/decommission an agent' })
    async deregister(@Param('agentId') agentId: string, @Request() req: any) {
        const client = req.client;
        return this.agentsService.deregister(agentId, client.id);
    }

    @Post(':agentId/notification-filter')
    @UseGuards(JwtOrApiKeyGuard)
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Update notification filter preferences for an agent' })
    async setNotificationFilter(
        @Param('agentId') agentId: string,
        @Body() filterDto: { show_critical: boolean; show_high: boolean; show_medium: boolean; show_low: boolean },
        @Request() req: any
    ) {
        const clientId = req.user?.clientId || req.client?.id;
        return this.agentsService.setNotificationFilter(agentId, filterDto, clientId ? String(clientId) : undefined);
    }

    @Post(':agentId/dashboard-link')
    @Throttle({
        short: { limit: 3, ttl: 1000 },
        medium: { limit: 5, ttl: 60000 },
        long: { limit: 20, ttl: 3600000 },
    })
    @UseGuards(ApiKeyGuard)
    @ApiHeader({ name: 'X-API-Key', required: true, description: 'Client API key for sensor authentication' })
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Generate signed SSO login dashboard redirect URL' })
    async getDashboardLink(
        @Param('agentId') agentId: string,
        @Request() req: any,
        @Body() body?: { alertId?: number },
    ) {
        const client = req.client;
        return this.agentsService.generateDashboardLink(
            String(client.id),
            client.slug,
            agentId,
            body?.alertId,
        );
    }

    @Post(':agentId/rotate-credentials')
    @Throttle({
        short: { limit: 3, ttl: 1000 },
        medium: { limit: 5, ttl: 60000 },
        long: { limit: 20, ttl: 3600000 },
    })
    @UseGuards(ApiKeyGuard)
    @ApiHeader({ name: 'X-API-Key', required: true, description: 'Client API key for sensor authentication' })
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Rotate MQTT credentials for an agent' })
    async rotateCredentials(
        @Param('agentId') agentId: string,
        @Request() req: any
    ) {
        const client = req.client;
        return this.agentsService.rotateCredentials(agentId, client.id);
    }

    @Get(':agentId/config')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('analyst', 'admin', 'super_admin')
    @ApiOperation({ summary: 'Get current effective agent config (default + overrides)' })
    async getAgentConfig(@Param('agentId') agentId: string, @Request() req: any) {
        const userRoles = req.user.roles || [];
        const isSuperAdmin = userRoles.includes('super_admin');
        const clientId = isSuperAdmin ? null : req.user.clientId;
        return this.agentsService.getAgentConfig(agentId, clientId);
    }

    @Patch(':agentId/config')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'super_admin')
    @ApiOperation({ summary: 'Update agent config overrides directly (Admin only)' })
    async updateAgentConfig(
        @Param('agentId') agentId: string,
        @Body() body: any,
        @Request() req: any,
    ) {
        const userRoles = req.user.roles || [];
        const isSuperAdmin = userRoles.includes('super_admin');
        const clientId = isSuperAdmin ? null : req.user.clientId;
        const userId = req.user.sub;
        return this.agentsService.updateAgentConfig(agentId, body, clientId, userId);
    }

    @Post(':agentId/config/propose')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('analyst', 'admin', 'super_admin')
    @ApiOperation({ summary: 'Propose config changes (Analyst or Admin)' })
    async proposeAgentConfig(
        @Param('agentId') agentId: string,
        @Body() body: any,
        @Request() req: any,
    ) {
        const userRoles = req.user.roles || [];
        const isSuperAdmin = userRoles.includes('super_admin');
        const clientId = isSuperAdmin ? null : req.user.clientId;
        const userId = req.user.sub;
        return this.agentsService.proposeAgentConfig(agentId, body, clientId, userId);
    }

    @Get(':agentId/config/proposed')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('analyst', 'admin', 'super_admin')
    @ApiOperation({ summary: 'Get pending proposed config changes' })
    async getProposedAgentConfig(@Param('agentId') agentId: string, @Request() req: any) {
        const userRoles = req.user.roles || [];
        const isSuperAdmin = userRoles.includes('super_admin');
        const clientId = isSuperAdmin ? null : req.user.clientId;
        return this.agentsService.getProposedAgentConfig(agentId, clientId);
    }

    @Post(':agentId/config/approve')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'super_admin')
    @ApiOperation({ summary: 'Approve and apply pending proposed config changes (Admin only)' })
    async approveAgentConfig(
        @Param('agentId') agentId: string,
        @Request() req: any,
    ) {
        const userRoles = req.user.roles || [];
        const isSuperAdmin = userRoles.includes('super_admin');
        const clientId = isSuperAdmin ? null : req.user.clientId;
        const userId = req.user.sub;
        return this.agentsService.approveAgentConfig(agentId, clientId, userId);
    }

    @Get(':agentId/update-status')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('analyst', 'admin', 'super_admin')
    @ApiOperation({ summary: 'Get binary update status of agent' })
    async getAgentUpdateStatus(@Param('agentId') agentId: string, @Request() req: any) {
        const userRoles = req.user.roles || [];
        const isSuperAdmin = userRoles.includes('super_admin');
        const clientId = isSuperAdmin ? null : req.user.clientId;
        return this.agentsService.getAgentUpdateStatus(agentId, clientId);
    }
}

