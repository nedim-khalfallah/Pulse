import { Controller, Get, Param, Query, Patch, Delete, Body, UseGuards, Request, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { AlertsService } from './alerts.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';

@ApiTags('alerts')
@Controller('alerts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AlertsController {
    constructor(private alertsService: AlertsService) { }

    @Get()
    @RequirePermissions('alerts.read')
    @ApiOperation({ summary: 'Get all alerts with optional filters' })
    @ApiQuery({ name: 'severity', required: false })
    @ApiQuery({ name: 'state', required: false })
    @ApiQuery({ name: 'sensorId', required: false })
    findAll(
        @Request() req,
        @Query('severity') severity?: string,
        @Query('state') state?: string,
        @Query('sensorId') sensorId?: string,
    ) {
        const clientId = req.user.clientId;
        return this.alertsService.findAll(clientId, {
            severity,
            state,
            sensorId: sensorId ? +sensorId : undefined,
        });
    }

    @Get('stats/severity')
    @RequirePermissions('alerts.read')
    @ApiOperation({ summary: 'Get alert severity counts' })
    getSeverityCounts(@Request() req) {
        const clientId = req.user.clientId;
        return this.alertsService.getSeverityCounts(clientId);
    }

    @Get('stats/state')
    @RequirePermissions('alerts.read')
    @ApiOperation({ summary: 'Get alert state counts' })
    getStateCounts(@Request() req) {
        const clientId = req.user.clientId;
        return this.alertsService.getStateCounts(clientId);
    }

    @Get(':id')
    @RequirePermissions('alerts.read')
    @ApiOperation({ summary: 'Get alert by ID' })
    findOne(@Request() req, @Param('id') id: string) {
        const clientId = req.user.clientId;
        return this.alertsService.findOne(clientId, +id);
    }

    @Get(':id/transitions')
    @RequirePermissions('alerts.read')
    @ApiOperation({ summary: 'Get alert state transition history' })
    getTransitions(@Request() req, @Param('id') id: string) {
        const clientId = req.user.clientId;
        return this.alertsService.getAlertTransitions(clientId, +id);
    }

    @Patch(':id/status')
    @RequirePermissions('alerts.write', 'alerts.manage')
    @ApiOperation({ summary: 'Update alert status' })
    updateStatus(
        @Request() req,
        @Param('id') id: string,
        @Body('status') status: string,
        @Body('reason') reason?: string,
    ) {
        const clientId = req.user.clientId;
        const userId = req.user.sub;
        return this.alertsService.updateStatus(clientId, +id, status, +userId, reason);
    }

    @Patch(':id/assign')
    @RequirePermissions('alerts.manage')
    @ApiOperation({ summary: 'Assign alert to user' })
    assign(@Request() req, @Param('id') id: string, @Body('userId') userId: number) {
        const clientId = req.user.clientId;
        return this.alertsService.assign(clientId, +id, userId);
    }

    @Delete(':id')
    @RequirePermissions('alerts.manage')
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({ summary: 'Delete an alert' })
    async remove(@Request() req, @Param('id') id: string) {
        const clientId = req.user.clientId;
        await this.alertsService.deleteAlert(clientId, +id);
    }
}
