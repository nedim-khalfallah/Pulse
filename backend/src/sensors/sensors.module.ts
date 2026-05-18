import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { Sensor } from './entities/sensor.entity';
import { SensorMetadata } from './entities/sensor-metadata.entity';
import { Client } from '../clients/entities/client.entity';
import { SensorsService } from './sensors.service';
import { SensorsController } from './sensors.controller';
import { HeartbeatMonitorService } from './heartbeat-monitor.service';
import { DownloadModule } from '../download/download.module';

@Module({
    imports: [
        TypeOrmModule.forFeature([Sensor, SensorMetadata, Client]),
        ScheduleModule.forRoot(),
        DownloadModule,
    ],
    controllers: [SensorsController],
    providers: [SensorsService, HeartbeatMonitorService],
    exports: [SensorsService, HeartbeatMonitorService],
})
export class SensorsModule { }
