import { Controller, Get, Param, Query, Post, Body, Ip, NotFoundException, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { SensorsService } from './sensors.service';
import { RegisterSensorDto } from './dto/register-sensor.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('sensors')
@Controller('sensors')
@ApiBearerAuth()
export class SensorsController {
    constructor(private sensorsService: SensorsService) { }

    @Post('register')
    @UseGuards(JwtAuthGuard)
    @ApiOperation({ summary: 'Register a new sensor' })
    register(@Request() req, @Body() registerSensorDto: RegisterSensorDto) {
        const clientId = req.user.clientId;
        return this.sensorsService.register(clientId, registerSensorDto);
    }

    @Post(':id/heartbeat')
    @UseGuards(JwtAuthGuard)
    @ApiOperation({ summary: 'Send heartbeat' })
    heartbeat(@Request() req, @Param('id') id: string, @Ip() ip: string) {
        const clientId = req.user.clientId;
        return this.sensorsService.heartbeat(clientId, +id, ip);
    }

    @Get()
    @UseGuards(JwtAuthGuard)
    @ApiOperation({ summary: 'Get all sensors' })
    @ApiQuery({ name: 'status', required: false })
    findAll(@Request() req, @Query('status') status?: string) {
        const clientId = req.user.clientId;
        return this.sensorsService.findAll(clientId, status);
    }

    @Get('status/counts')
    @UseGuards(JwtAuthGuard)
    @ApiOperation({ summary: 'Get sensor status counts' })
    getStatusCounts(@Request() req) {
        const clientId = req.user.clientId;
        return this.sensorsService.getStatusCounts(clientId);
    }

    @Get(':id')
    @UseGuards(JwtAuthGuard)
    @ApiOperation({ summary: 'Get sensor by ID' })
    async findOne(@Request() req, @Param('id') id: string) {
        const clientId = req.user.clientId;
        const sensor = await this.sensorsService.getSensorWithMetadata(clientId, +id);
        if (!sensor) {
            throw new NotFoundException(`Sensor with ID ${id} not found`);
        }
        return sensor;
    }
}

