import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HealthService } from './health.service';
import { HealthController } from './health.controller';
import { Sensor } from '../../sensors/entities/sensor.entity';
import { TelemetryEvent } from '../../telemetry/entities/telemetry.entity';
import { Alert } from '../../alerts/entities/alert.entity';

@Module({
    imports: [
        TypeOrmModule.forFeature([Sensor, TelemetryEvent, Alert]),
    ],
    controllers: [HealthController],
    providers: [HealthService],
    exports: [HealthService],
})
export class HealthModule { }
