import { Controller, Get, Post, Param, Query, Patch, Delete, Body, UseGuards, Request, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { AlertsService } from './alerts.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { UpdateAlertStatusDto } from './dto/update-alert-status.dto';
import { SubmitMlFeedbackDto } from './dto/submit-ml-feedback.dto';

@ApiTags('alerts')
@Controller('alerts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AlertsController {
    constructor(private alertsService: AlertsService) { }

    @Get()
    @SkipThrottle()
    @RequirePermissions('alerts.read')
    @ApiOperation({ summary: 'Get all alerts with optional filters, pagination, and sorting' })
    @ApiQuery({ name: 'severity', required: false })
    @ApiQuery({ name: 'state', required: false })
    @ApiQuery({ name: 'sensorId', required: false })
    @ApiQuery({ name: 'page', required: false, type: Number })
    @ApiQuery({ name: 'limit', required: false, type: Number })
    @ApiQuery({ name: 'sortBy', required: false })
    @ApiQuery({ name: 'sortOrder', required: false, enum: ['ASC', 'DESC'] })
    @ApiQuery({ name: 'search', required: false })
    @ApiQuery({ name: 'startDate', required: false })
    @ApiQuery({ name: 'endDate', required: false })
    findAll(
        @Request() req,
        @Query('severity') severity?: string,
        @Query('state') state?: string,
        @Query('sensorId') sensorId?: string,
        @Query('page') page?: string,
        @Query('limit') limit?: string,
        @Query('sortBy') sortBy?: string,
        @Query('sortOrder') sortOrder?: 'ASC' | 'DESC',
        @Query('search') search?: string,
        @Query('startDate') startDate?: string,
        @Query('endDate') endDate?: string,
    ) {
        const clientId = req.user.clientId;
        return this.alertsService.findAll(clientId, {
            severity,
            state,
            sensorId: sensorId ? +sensorId : undefined,
            page: page ? +page : undefined,
            limit: limit ? +limit : undefined,
            sortBy,
            sortOrder,
            search,
            startDate,
            endDate,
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
        @Body() dto: UpdateAlertStatusDto,
    ) {
        const clientId = req.user.clientId;
        const userId = req.user.sub;
        return this.alertsService.updateStatus(clientId, +id, dto.status, +userId, dto.reason);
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

    @Post(':id/feedback')
    @RequirePermissions('alerts.write')
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({ summary: 'Submit analyst ML feedback for active learning' })
    async submitFeedback(
        @Request() req,
        @Param('id') id: string,
        @Body() dto: SubmitMlFeedbackDto,
    ) {
        const clientId = req.user.clientId;
        const userId = req.user.sub;
        await this.alertsService.submitFeedback(
            clientId,
            +id,
            dto.analystLabel,
            dto.notes,
            +userId,
        );
    }
}
