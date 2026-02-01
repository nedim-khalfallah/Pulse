import { Controller, Get, Query, Post, Body } from '@nestjs/common';
import { CreateTelemetryBatchDto } from './dto/create-telemetry-batch.dto';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { TelemetryService } from './telemetry.service';

@ApiTags('telemetry')
@Controller('telemetry')
export class TelemetryController {
    constructor(private telemetryService: TelemetryService) { }

    @Get('events')
    @ApiOperation({ summary: 'Get telemetry events' })
    @ApiQuery({ name: 'sensorId', required: false })
    @ApiQuery({ name: 'limit', required: false })
    findAll(@Query('sensorId') sensorId?: string, @Query('limit') limit?: string) {
        return this.telemetryService.findAll(
            sensorId ? +sensorId : undefined,
            limit ? +limit : 50,
        );
    }

    @Post('ingest')
    @ApiOperation({ summary: 'Ingest telemetry batch' })
    ingest(@Body() createBatchDto: CreateTelemetryBatchDto) {
        // In a real scenario, we'd validate sensor via auth token/serial,
        // and extract sensorId from there. For now, assuming sensorSerialNumber is in DTO.
        // We need to resolve sensorId from serialNumber.
        // The service should probably handle this resolution or we inject SensorsService?
        // Let's pass the serial number down or resolve it here if we want to stick to IDs in DB.
        // For simplicity now, we might need to resolve it.
        // But TelemetryService doesn't have SensorsRepository.
        // Let's assume we can fetch sensor by serial number in TelemetryService if we inject SensorsService or Repository?
        // Or cleaner: TelemetryService shouldn't know about Sensors logic?
        // Re-thinking: Ideally Authentication (Sensor Auth) provides the Sensor ID in the user object.
        // If we use JWT for sensors (which we should via register -> login -> token), logic is cleaner.
        // For now, let's mock the sensorId or require it in the DTO or resolve it.
        // Given simplicity, let's just use a dummy sensorId or ask user to provide it, but DTO has serialNumber.
        // I'll update TelemetryService to accept DTO and handle logic (maybe just store serialNumber for now if we can't resolve?)
        // The schema uses sensor_id (BIGINT).
        // I'll just pass a hardcoded 0 (or TODO comment) for now as authentication/resolution isn't fully wired for sensors yet.
        const sensorId = 1; // Placeholder
        return this.telemetryService.ingestBatch(createBatchDto, sensorId);
    }
}
