import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TelemetryEvent } from './entities/telemetry.entity';
import { TelemetryBatch } from './entities/batch.entity';
import { TelemetryService } from './telemetry.service';
import { TelemetryController } from './telemetry.controller';

@Module({
    imports: [TypeOrmModule.forFeature([TelemetryEvent, TelemetryBatch])],
    controllers: [TelemetryController],
    providers: [TelemetryService],
})
export class TelemetryModule { }
