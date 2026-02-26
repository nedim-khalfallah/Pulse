import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { HealthService } from './health.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../../auth/guards/super-admin.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator';

@ApiTags('superadmin-health')
@Controller('superadmin/health')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SuperAdminGuard, PermissionsGuard)
export class HealthController {
    constructor(private healthService: HealthService) { }

    @Get()
    @RequirePermissions('superadmin.health.read')
    @ApiOperation({ summary: 'Get current system health metrics' })
    async getHealth() {
        return this.healthService.getHealthMetrics();
    }

    @Get('history')
    @RequirePermissions('superadmin.health.read')
    @ApiOperation({ summary: 'Get health metrics history' })
    @ApiQuery({ name: 'hours', required: false, type: Number })
    async getHealthHistory(@Query('hours') hours?: string) {
        const hoursNum = hours ? parseInt(hours, 10) : 24;
        return this.healthService.getHealthHistory(hoursNum);
    }
}
