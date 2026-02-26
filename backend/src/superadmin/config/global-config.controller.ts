import { Controller, Get, Put, Body, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { GlobalConfigService, ConfigData } from './global-config.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../../auth/guards/super-admin.guard';

@ApiTags('superadmin/config')
@Controller('superadmin/config')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class GlobalConfigController {
    constructor(private configService: GlobalConfigService) { }

    @Get()
    @ApiOperation({ summary: 'Get global system configuration' })
    async getConfig(): Promise<ConfigData> {
        return this.configService.getConfig();
    }

    @Put()
    @ApiOperation({ summary: 'Update global system configuration' })
    async updateConfig(
        @Body() data: Partial<ConfigData>,
        @Request() req: any,
    ): Promise<ConfigData> {
        return this.configService.updateConfig(data, req.user?.id);
    }

    @Get('defaults')
    @ApiOperation({ summary: 'Get default configuration values' })
    async getDefaults(): Promise<ConfigData> {
        return this.configService.getDefaults();
    }
}
