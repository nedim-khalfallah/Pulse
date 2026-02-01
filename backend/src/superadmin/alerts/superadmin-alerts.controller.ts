import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../../auth/guards/super-admin.guard';
import { SuperAdminAlertsService } from './superadmin-alerts.service';

@ApiTags('superadmin-alerts')
@Controller('superadmin/alerts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class SuperAdminAlertsController {
    constructor(private readonly superAdminAlertsService: SuperAdminAlertsService) { }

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
}
