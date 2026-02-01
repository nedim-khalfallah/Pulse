import { Controller, Get, Param, Query, Patch, Body, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { AlertsService } from './alerts.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('alerts')
@Controller('alerts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class AlertsController {
    constructor(private alertsService: AlertsService) { }

    @Get()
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
    @ApiOperation({ summary: 'Get alert severity counts' })
    getSeverityCounts(@Request() req) {
        const clientId = req.user.clientId;
        return this.alertsService.getSeverityCounts(clientId);
    }

    @Get('stats/state')
    @ApiOperation({ summary: 'Get alert state counts' })
    getStateCounts(@Request() req) {
        const clientId = req.user.clientId;
        return this.alertsService.getStateCounts(clientId);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get alert by ID' })
    findOne(@Request() req, @Param('id') id: string) {
        const clientId = req.user.clientId;
        return this.alertsService.findOne(clientId, +id);
    }

    @Get(':id/transitions')
    @ApiOperation({ summary: 'Get alert state transition history' })
    getTransitions(@Request() req, @Param('id') id: string) {
        const clientId = req.user.clientId;
        return this.alertsService.getAlertTransitions(clientId, +id);
    }

    @Patch(':id/status')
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
    @ApiOperation({ summary: 'Assign alert to user' })
    assign(@Request() req, @Param('id') id: string, @Body('userId') userId: number) {
        const clientId = req.user.clientId;
        return this.alertsService.assign(clientId, +id, userId);
    }
}

