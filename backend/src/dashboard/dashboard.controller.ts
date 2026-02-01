import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';

@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
    constructor(private dashboardService: DashboardService) { }

    @Get('layouts')
    @ApiOperation({ summary: 'Get user dashboard layouts' })
    findLayouts(@Query('userId') userId: string) {
        return this.dashboardService.findByUser(+userId);
    }
}
