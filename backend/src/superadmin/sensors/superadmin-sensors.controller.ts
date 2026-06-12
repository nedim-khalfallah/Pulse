import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../../auth/guards/super-admin.guard';
import { SuperAdminSensorsService } from './superadmin-sensors.service';
import { RegisterSensorDto } from '../../sensors/dto/register-sensor.dto';

@ApiTags('superadmin-sensors')
@Controller('superadmin/sensors')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class SuperAdminSensorsController {
    constructor(private readonly superAdminSensorsService: SuperAdminSensorsService) { }

    @Get()
    @ApiOperation({ summary: 'Get all sensors across all clients' })
    @ApiQuery({ name: 'clientId', required: false })
    @ApiQuery({ name: 'status', required: false })
    @ApiQuery({ name: 'type', required: false })
    async findAll(
        @Query('clientId') clientId?: string,
        @Query('status') status?: string,
        @Query('type') type?: string,
    ) {
        return this.superAdminSensorsService.findAll({
            clientId,
            status,
            type,
        });
    }

    @Get('stats/overview')
    @ApiOperation({ summary: 'Get sensor statistics across all clients' })
    async getOverview() {
        return this.superAdminSensorsService.getOverviewStats();
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get sensor by ID with full details' })
    async findOne(@Param('id') id: string) {
        return this.superAdminSensorsService.findOneWithDetails(+id);
    }

    @Post()
    @ApiOperation({ summary: 'Register sensor for any client' })
    async register(@Body() registerSensorDto: RegisterSensorDto & { clientId: string }) {
        return this.superAdminSensorsService.register(registerSensorDto);
    }

    @Put(':id/enable')
    @ApiOperation({ summary: 'Enable sensor' })
    async enable(@Param('id') id: string) {
        return this.superAdminSensorsService.setStatus(+id, 'active');
    }

    @Put(':id/disable')
    @ApiOperation({ summary: 'Disable sensor' })
    async disable(@Param('id') id: string) {
        return this.superAdminSensorsService.setStatus(+id, 'inactive');
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete sensor (soft delete)' })
    async remove(@Param('id') id: string) {
        return this.superAdminSensorsService.remove(+id);
    }

    @Get(':id/logs')
    @ApiOperation({ summary: 'Get sensor-specific logs' })
    @ApiQuery({ name: 'limit', required: false })
    async getSensorLogs(
        @Param('id') id: string,
        @Query('limit') limit?: string,
    ) {
        return this.superAdminSensorsService.getSensorLogs(+id, limit ? +limit : 100);
    }

    @Post(':id/remote-wipe')
    @ApiOperation({ summary: 'Send remote wipe command to sensor' })
    async remoteWipe(@Param('id') id: string) {
        return this.superAdminSensorsService.remoteWipe(+id);
    }
}
