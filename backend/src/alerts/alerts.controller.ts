import { Controller, Get, Post, Param, Query, Patch, Delete, Body, UseGuards, Request, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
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
    @SkipThrottle()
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
    @SkipThrottle()
    @RequirePermissions('alerts.read')
    @ApiOperation({ summary: 'Get alert severity counts' })
    getSeverityCounts(@Request() req) {
        const clientId = req.user.clientId;
        return this.alertsService.getSeverityCounts(clientId);
    }

    @Get('stats/state')
    @SkipThrottle()
    @RequirePermissions('alerts.read')
    @ApiOperation({ summary: 'Get alert state counts' })
    getStateCounts(@Request() req) {
        const clientId = req.user.clientId;
        return this.alertsService.getStateCounts(clientId);
    }

    @Get('stats/ml-classes')
    @SkipThrottle()
    @RequirePermissions('alerts.read')
    @ApiOperation({ summary: 'Get ML threat class distribution' })
    getMlClassDistribution(@Request() req) {
        const clientId = req.user.clientId;
        return this.alertsService.getMlClassDistribution(clientId);
    }

    @Get('stats/detection-source')
    @SkipThrottle()
    @RequirePermissions('alerts.read')
    @ApiOperation({ summary: 'Get detection source breakdown (rule / ml / hybrid)' })
    getDetectionSourceStats(@Request() req) {
        const clientId = req.user.clientId;
        return this.alertsService.getDetectionSourceStats(clientId);
    }

    @Get('stats/top-ml-classes')
    @SkipThrottle()
    @RequirePermissions('alerts.read')
    @ApiOperation({ summary: 'Get top ML threat classes by alert count' })
    @ApiQuery({ name: 'limit', required: false, type: Number })
    getTopMlClasses(@Request() req, @Query('limit') limit?: number) {
        const clientId = req.user.clientId;
        return this.alertsService.getTopMlClasses(clientId, limit ? +limit : 10);
    }

    @Get(':id')
    @SkipThrottle()
    @RequirePermissions('alerts.read')
    @ApiOperation({ summary: 'Get alert by ID' })
    findOne(@Request() req, @Param('id') id: string) {
        const clientId = req.user.clientId;
        return this.alertsService.findOne(clientId, +id);
    }

    @Get(':id/transitions')
    @SkipThrottle()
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

    @Post('bulk-delete')
    @RequirePermissions('alerts.manage')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Bulk delete alerts' })
    async bulkDelete(@Request() req, @Body('ids') ids: number[]) {
        const clientId = req.user.clientId;
        await this.alertsService.bulkDelete(clientId, ids);
        return { deleted: ids.length };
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
