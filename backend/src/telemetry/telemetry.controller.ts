import { Controller, Get, Query, Post, Body, UseGuards, Request } from '@nestjs/common';
import { CreateTelemetryBatchDto } from './dto/create-telemetry-batch.dto';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { TelemetryService } from './telemetry.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { ApiKeyGuard } from '../auth/guards/api-key.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';

@ApiTags('telemetry')
@Controller('telemetry')
export class TelemetryController {
    constructor(private telemetryService: TelemetryService) { }

    @Get('events')
    @UseGuards(JwtAuthGuard, PermissionsGuard)
    @ApiBearerAuth()
    @RequirePermissions('telemetry.read')
    @ApiOperation({ summary: 'Get telemetry events' })
    @ApiQuery({ name: 'sensorId', required: false })
    @ApiQuery({ name: 'limit', required: false })
    findAll(@Query('sensorId') sensorId?: string, @Query('limit') limit?: string) {
        return this.telemetryService.findAll(
            sensorId ? +sensorId : undefined,
            limit ? +limit : 50,
        );
    }

    /**
     * Ingest telemetry data from sensors.
     * Protected by API key authentication (sensors use the client's API key).
     */
    @Post('ingest')
    @UseGuards(ApiKeyGuard)
    @ApiHeader({ name: 'X-API-Key', required: true, description: 'Client API key for sensor authentication' })
    @ApiOperation({ summary: 'Ingest telemetry batch from sensor' })
    ingest(@Request() req, @Body() createBatchDto: CreateTelemetryBatchDto) {
        // Client info is attached by ApiKeyGuard
        const clientId = req.client?.id;

        // TODO: Resolve sensorId from serialNumber in the batch
        // For now, the sensor should be identified by its serial number in the batch
        const sensorId = 1; // Placeholder - should be resolved from serialNumber

        return this.telemetryService.ingestBatch(createBatchDto, sensorId);
    }

    /**
     * Report agent tampering attempt.
     */
    @Post('tamper')
    @UseGuards(ApiKeyGuard)
    @ApiHeader({ name: 'X-API-Key', required: true, description: 'Client API key for sensor authentication' })
    @ApiOperation({ summary: 'Report agent tampering attempt' })
    tamper(@Request() req, @Body() body: any) {
        const clientId = req.client?.id;
        return this.telemetryService.handleTamperAlert(clientId, body);
    }

    /**
     * Report canary file modification.
     */
    @Post('canary')
    @UseGuards(ApiKeyGuard)
    @ApiHeader({ name: 'X-API-Key', required: true, description: 'Client API key for sensor authentication' })
    @ApiOperation({ summary: 'Report canary file modification' })
    canary(@Request() req, @Body() body: any) {
        const clientId = req.client?.id;
        return this.telemetryService.handleCanaryAlert(clientId, body);
    }

    /**
     * Report honey token (deception) access.
     */
    @Post('deception')
    @UseGuards(ApiKeyGuard)
    @ApiHeader({ name: 'X-API-Key', required: true, description: 'Client API key for sensor authentication' })
    @ApiOperation({ summary: 'Report decoy honey token access' })
    deception(@Request() req, @Body() body: any) {
        const clientId = req.client?.id;
        return this.telemetryService.handleDeceptionAlert(clientId, body);
    }
}

