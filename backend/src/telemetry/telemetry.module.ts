import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TelemetryEvent } from './entities/telemetry.entity';
import { TelemetryBatch } from './entities/batch.entity';
import { TelemetryService } from './telemetry.service';
import { TelemetryController } from './telemetry.controller';
import { TelemetryGateway } from './telemetry.gateway';
import { Client } from '../clients/entities/client.entity';
import { ApiKeyGuard } from '../auth/guards/api-key.guard';

@Module({
    imports: [TypeOrmModule.forFeature([TelemetryEvent, TelemetryBatch, Client])],
    controllers: [TelemetryController],
    providers: [TelemetryService, ApiKeyGuard, TelemetryGateway],
})
export class TelemetryModule { }

