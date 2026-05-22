import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmailService } from './email.service';
import { WeeklyDigestScheduler } from './weekly-digest.scheduler';
import { Client } from '../clients/entities/client.entity';
import { Alert } from '../alerts/entities/alert.entity';
import { Sensor } from '../sensors/entities/sensor.entity';

@Module({
    imports: [
        ConfigModule,
        TypeOrmModule.forFeature([Client, Alert, Sensor]),
    ],
    providers: [EmailService, WeeklyDigestScheduler],
    exports: [EmailService],
})
export class EmailModule { }

