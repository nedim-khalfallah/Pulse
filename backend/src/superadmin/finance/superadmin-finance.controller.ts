import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../../auth/guards/super-admin.guard';
import { SuperAdminFinanceService } from './superadmin-finance.service';

@ApiTags('superadmin-finance')
@Controller('superadmin/finance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class SuperAdminFinanceController {
    constructor(private readonly financeService: SuperAdminFinanceService) { }

    @Get('stats')
    @ApiOperation({ summary: 'Get financial statistics (Revenue, Plans)' })
    async getStats() {
        return this.financeService.getFinanceStats();
    }
}
