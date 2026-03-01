import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../../auth/guards/super-admin.guard';
import { SuperAdminLogsService } from './superadmin-logs.service';

@ApiTags('superadmin-logs')
@Controller('superadmin/logs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class SuperAdminLogsController {
    constructor(private readonly superAdminLogsService: SuperAdminLogsService) { }

    @Get()
    @ApiOperation({ summary: 'Get all logs across all clients' })
    @ApiQuery({ name: 'clientId', required: false })
    @ApiQuery({ name: 'eventType', required: false })
    @ApiQuery({ name: 'limit', required: false })
    @ApiQuery({ name: 'offset', required: false })
    @ApiQuery({ name: 'startDate', required: false })
    @ApiQuery({ name: 'endDate', required: false })
    async findAll(
        @Query('clientId') clientId?: string,
        @Query('eventType') eventType?: string,
        @Query('limit') limit?: string,
        @Query('offset') offset?: string,
        @Query('startDate') startDate?: string,
        @Query('endDate') endDate?: string,
    ) {
        return this.superAdminLogsService.findAll({
            clientId,
            eventType,
            limit: limit ? +limit : undefined,
            offset: offset ? +offset : undefined,
            startDate,
            endDate,
        });
    }

    @Get('stats')
    @ApiOperation({ summary: 'Get global log statistics' })
    async getStats() {
        return this.superAdminLogsService.getStats();
    }
}
