import { Controller, Get, Patch, Delete, Param, Body, Query, UseGuards, Request, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../../auth/guards/super-admin.guard';
import { SuperAdminAlertsService } from './superadmin-alerts.service';
import { BulkUpdateAlertsDto } from '../../alerts/dto/bulk-update-alerts.dto';
import { AlertsService } from '../../alerts/alerts.service';

@ApiTags('superadmin-alerts')
@Controller('superadmin/alerts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class SuperAdminAlertsController {
    constructor(
        private readonly superAdminAlertsService: SuperAdminAlertsService,
        private readonly alertsService: AlertsService,
    ) { }

    @Get()
    @ApiOperation({ summary: 'Get all alerts across all clients' })
    @ApiQuery({ name: 'clientId', required: false })
    @ApiQuery({ name: 'severity', required: false })
    @ApiQuery({ name: 'status', required: false })
    @ApiQuery({ name: 'limit', required: false })
    @ApiQuery({ name: 'offset', required: false })
    async findAll(
        @Query('clientId') clientId?: string,
        @Query('severity') severity?: string,
        @Query('status') status?: string,
        @Query('limit') limit?: string,
        @Query('offset') offset?: string,
    ) {
        return this.superAdminAlertsService.findAll({
            clientId,
            severity,
            status,
            limit: limit ? +limit : undefined,
            offset: offset ? +offset : undefined,
        });
    }

    @Get('stats')
    @ApiOperation({ summary: 'Get global alert statistics' })
    async getStats() {
        return this.superAdminAlertsService.getStats();
    }

    @Get('stats/ml-classes')
    @ApiOperation({ summary: 'Get global ML threat class distribution across all clients' })
    async getGlobalMlClassDistribution() {
        return this.alertsService.getGlobalMlClassDistribution();
    }

    @Get('stats/detection-source')
    @ApiOperation({ summary: 'Get global detection source breakdown (rule / ml / hybrid) across all clients' })
    async getGlobalDetectionSourceStats() {
        return this.alertsService.getGlobalDetectionSourceStats();
    }

    @Patch('bulk')
    @ApiOperation({ summary: 'Bulk update alerts' })
    async bulkUpdate(@Body() bulkUpdateDto: BulkUpdateAlertsDto, @Request() req) {
        return this.alertsService.bulkUpdate(
            bulkUpdateDto.alertIds,
            bulkUpdateDto.updates,
            req.user.id
        );
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a single alert' })
    update(@Param('id') id: string, @Body() updates: any, @Request() req) {
        return this.alertsService.updateAlert(+id, updates, req.user?.id);
    }

    @Delete(':id')
    @HttpCode(HttpStatus.NO_CONTENT)
    async remove(@Param('id') id: string) {
        await this.superAdminAlertsService.delete(+id);
    }
}
