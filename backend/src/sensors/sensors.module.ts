import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Sensor } from './entities/sensor.entity';
import { SensorMetadata } from './entities/sensor-metadata.entity';
import { SensorsService } from './sensors.service';
import { SensorsController } from './sensors.controller';

@Module({
    imports: [TypeOrmModule.forFeature([Sensor, SensorMetadata])],
    controllers: [SensorsController],
    providers: [SensorsService],
    exports: [SensorsService],
})
export class SensorsModule { }
