import { Controller, Get, Param, Query, Post, Put, Delete, Body, Ip, NotFoundException, UseGuards, Request, Headers, UnauthorizedException, Logger, HttpCode, HttpStatus, Inject, forwardRef, Patch } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { SensorsService } from './sensors.service';
import { HeartbeatMonitorService } from './heartbeat-monitor.service';
import { RegisterSensorDto } from './dto/register-sensor.dto';
import { AutoRegisterSensorDto } from './dto/auto-register-sensor.dto';
import { PatchSensorDto } from './dto/patch-sensor.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { DownloadService } from '../download/download.service';
import { AgentsService } from '../agents/agents.service';

@ApiTags('sensors')
@Controller('sensors')
@ApiBearerAuth()
export class SensorsController {
    private readonly logger = new Logger(SensorsController.name);

    constructor(
        private sensorsService: SensorsService,
        private heartbeatMonitor: HeartbeatMonitorService,
        private downloadService: DownloadService,
        @Inject(forwardRef(() => AgentsService))
        private agentsService: AgentsService,
    ) { }

    /**
     * Auto-register endpoint for sensors (no JWT required - uses API key)
     * This endpoint is protected by API key authentication, not JWT
     */
    @Post('auto-register')
    @ApiOperation({ summary: 'Auto-register a sensor using client API key' })
    @ApiHeader({ name: 'X-API-Key', required: true, description: 'Client API key for authentication' })
    async autoRegister(
        @Headers('x-api-key') apiKey: string,
        @Body() dto: AutoRegisterSensorDto,
        @Ip() ip: string
    ) {
        if (!apiKey) {
            this.logger.warn(`Auto-register attempt without API key from IP: ${ip}`);
            throw new UnauthorizedException('API key required');
        }

        try {
            const result = await this.sensorsService.autoRegister(apiKey, dto, ip);
            this.logger.log(`Sensor auto-registered: ${dto.serialNumber} for client ${dto.clientSlug}`);
            return result;
        } catch (error) {
            this.logger.error(`Auto-register failed for ${dto.serialNumber}: ${error.message}`);
            throw error;
        }
    }

    @Post('register')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.write')
    @ApiOperation({ summary: 'Register a new sensor' })
    register(@Request() req, @Body() registerSensorDto: RegisterSensorDto) {
        const clientId = req.user.clientId;
        return this.sensorsService.register(clientId, registerSensorDto);
    }

    @Post(':id/heartbeat')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.read')
    @ApiOperation({ summary: 'Send heartbeat' })
    async heartbeat(@Request() req, @Param('id') id: string, @Ip() ip: string) {
        const clientId = req.user.clientId;
        return this.sensorsService.heartbeat(clientId, +id, ip);
    }

    @Get()
    @SkipThrottle()
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.read')
    @ApiOperation({ summary: 'Get all sensors' })
    @ApiQuery({ name: 'status', required: false })
    findAll(@Request() req, @Query('status') status?: string) {
        const clientId = req.user.clientId;
        return this.sensorsService.findAll(clientId, status);
    }

    @Get('status/counts')
    @SkipThrottle()
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.read')
    @ApiOperation({ summary: 'Get sensor status counts' })
    getStatusCounts(@Request() req) {
        const clientId = req.user.clientId;
        return this.sensorsService.getStatusCounts(clientId);
    }

    @Get('health/stats')
    @SkipThrottle()
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.read')
    @ApiOperation({ summary: 'Get sensor health statistics' })
    getHealthStats() {
        return this.heartbeatMonitor.getSensorHealthStats();
    }

    @Post('health/check')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.write')
    @ApiOperation({ summary: 'Manually trigger offline sensor check' })
    triggerHealthCheck() {
        return this.heartbeatMonitor.triggerOfflineCheck();
    }

    @Get(':serialNumber/status')
    @SkipThrottle()
    @ApiOperation({ summary: 'Get sensor status by serial number anonymously' })
    async getStatus(@Param('serialNumber') serialNumber: string) {
        const sensor = await this.sensorsService.findOneBySerialNumber(serialNumber);
        if (!sensor) {
            throw new NotFoundException(`Sensor with serial number ${serialNumber} not found`);
        }
        return { status: sensor.status };
    }

    @Get(':id')
    @SkipThrottle()
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.read')
    @ApiOperation({ summary: 'Get sensor by ID' })
    async findOne(@Request() req, @Param('id') id: string) {
        const clientId = req.user.clientId;
        const sensor = await this.sensorsService.getSensorWithMetadata(clientId, +id);
        if (!sensor) {
            throw new NotFoundException(`Sensor with ID ${id} not found`);
        }
        return sensor;
    }

    @Get(':id/audit-log')
    @SkipThrottle()
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.read')
    @ApiOperation({ summary: 'Get paginated audit log for a sensor' })
    @ApiQuery({ name: 'page', required: false })
    @ApiQuery({ name: 'limit', required: false })
    async getAuditLog(
        @Request() req,
        @Param('id') id: string,
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        const clientId = req.user.clientId;
        const p = page ? parseInt(page, 10) : 1;
        const l = limit ? parseInt(limit, 10) : 50;
        return this.sensorsService.getAuditLog(clientId, +id, p, l);
    }

    @Put(':id/enable')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.write')
    @ApiOperation({ summary: 'Enable a sensor' })
    async enable(@Request() req, @Param('id') id: string) {
        const clientId = req.user.clientId;
        return this.sensorsService.setStatus(clientId, +id, 'active');
    }

    @Put(':id/disable')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.write')
    @ApiOperation({ summary: 'Disable a sensor' })
    async disable(@Request() req, @Param('id') id: string) {
        const clientId = req.user.clientId;
        return this.sensorsService.setStatus(clientId, +id, 'inactive');
    }

    @Delete(':id')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.write')
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({ summary: 'Delete a sensor (soft delete)' })
    async remove(@Request() req, @Param('id') id: string) {
        const clientId = req.user.clientId;
        await this.sensorsService.remove(clientId, +id);
    }

    @Post('provision-token')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.write')
    @ApiOperation({ summary: 'Generate a new provisioning token' })
    async generateProvisionToken(@Request() req, @Headers('host') host?: string) {
        const clientId = req.user.clientId;
        
        let token: string;
        let expiresAt: Date;
        
        if (process.env.NODE_ENV === 'production') {
            const result = await this.agentsService.generateToken({ clientId: String(clientId) });
            token = result.token;
            expiresAt = result.expiresAt;
        } else {
            // Embed the tenant ID inside the mock token so local dev auto-registers to the correct tenant
            token = `TOKEN-${clientId}-` + Math.random().toString(36).substring(2, 15).toUpperCase();
            expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        }
        
        const downloadUrl = this.downloadService.generateSetupDownloadUrl(token, host);
        return { 
            token, 
            provisionToken: token, 
            expiresAt,
            downloadUrl
        };
    }

    @Post(':id/trigger-update')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.write')
    @ApiOperation({ summary: 'Tell the Pulse agent on this sensor to update immediately' })
    async triggerUpdate(@Param('id') id: string) {
        return await this.agentsService.triggerUpdate(+id);
    }

    @Post(':id/pause')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.write')
    @ApiOperation({ summary: 'Pause a sensor' })
    async pause(
        @Request() req,
        @Param('id') id: string,
        @Body() body: { duration_minutes?: number; reason?: string }
    ) {
        const clientId = req.user.clientId;
        const sensor = await this.sensorsService.findOne(clientId, +id);
        if (!sensor) {
            throw new NotFoundException(`Sensor with ID ${id} not found`);
        }

        await this.sensorsService.setStatus(clientId, +id, 'maintenance');

        return this.agentsService.controlAgent(+id, 'pause', {
            duration_minutes: body.duration_minutes || 0,
            reason: body.reason || 'maintenance'
        });
    }

    @Post(':id/resume')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.write')
    @ApiOperation({ summary: 'Resume a paused sensor' })
    async resume(@Request() req, @Param('id') id: string) {
        const clientId = req.user.clientId;
        const sensor = await this.sensorsService.findOne(clientId, +id);
        if (!sensor) {
            throw new NotFoundException(`Sensor with ID ${id} not found`);
        }

        await this.sensorsService.setStatus(clientId, +id, 'active');

        return this.agentsService.controlAgent(+id, 'resume');
    }

    @Post(':id/command')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.write')
    @ApiOperation({ summary: 'Send a control command to a sensor' })
    async sendCommand(
        @Request() req,
        @Param('id') id: string,
        @Body() body: { command: string; params?: any }
    ) {
        const clientId = req.user.clientId;
        const sensor = await this.sensorsService.findOne(clientId, +id);
        if (!sensor) {
            throw new NotFoundException(`Sensor with ID ${id} not found`);
        }

        // Persist host isolation state in settings JSONB field
        if (body.command === 'isolate') {
            sensor.settings = { ...(sensor.settings || {}), isolated: true };
            await this.sensorsService.updateSettings(sensor);
        } else if (body.command === 'rejoin') {
            sensor.settings = { ...(sensor.settings || {}), isolated: false };
            await this.sensorsService.updateSettings(sensor);
        }

        return this.agentsService.controlAgent(+id, body.command, body.params);
    }

    @Patch(':id')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @RequirePermissions('sensors.write')
    @ApiOperation({ summary: 'Patch sensor fields (e.g. endpoint_profile)' })
    patchSensor(
        @Request() req,
        @Param('id') id: string,
        @Body() dto: PatchSensorDto
    ) {
        const clientId = req.user.clientId;
        const userId = req.user.sub;
        return this.sensorsService.patch(+id, dto, clientId, +userId);
    }
}

