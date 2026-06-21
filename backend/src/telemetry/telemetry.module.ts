import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TelemetryEvent } from './entities/telemetry.entity';
import { TelemetryBatch } from './entities/batch.entity';
import { TelemetryService } from './telemetry.service';
import { TelemetryController } from './telemetry.controller';
import { TelemetryGateway } from './telemetry.gateway';
import { Client } from '../clients/entities/client.entity';
import { ApiKeyGuard } from '../auth/guards/api-key.guard';
import { Sensor } from '../sensors/entities/sensor.entity';
import { Alert } from '../alerts/entities/alert.entity';
import { ClientExclusion } from '../exclusions/entities/exclusion.entity';

@Module({
    imports: [TypeOrmModule.forFeature([TelemetryEvent, TelemetryBatch, Client, Sensor, Alert, ClientExclusion])],
    controllers: [TelemetryController],
    providers: [TelemetryService, ApiKeyGuard, TelemetryGateway],
})
export class TelemetryModule { }

