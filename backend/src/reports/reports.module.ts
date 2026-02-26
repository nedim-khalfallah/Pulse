import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { ReportsController } from './reports.controller';
import { SuperAdminReportsController } from './superadmin-reports.controller';
import { ReportsService } from './reports.service';
import { Alert } from '../alerts/entities/alert.entity';
import { Sensor } from '../sensors/entities/sensor.entity';
import { Client } from '../clients/entities/client.entity';
import { Report } from './entities/report.entity';

@Module({
    imports: [
        TypeOrmModule.forFeature([Alert, Sensor, Client, Report]),
        ConfigModule,
    ],
    controllers: [ReportsController, SuperAdminReportsController],
    providers: [ReportsService],
    exports: [ReportsService],
})
export class ReportsModule { }
