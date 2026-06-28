import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HealthScoreHistory } from './entities/health-score-history.entity';
import { Sensor } from '../sensors/entities/sensor.entity';
import { Alert } from '../alerts/entities/alert.entity';
import { AuditLog } from '../logs/entities/audit-log.entity';
import { ClientExclusion } from '../exclusions/entities/exclusion.entity';
import { HealthService } from './health.service';
import { HealthController } from './health.controller';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            HealthScoreHistory,
            Sensor,
            Alert,
            AuditLog,
            ClientExclusion,
        ]),
    ],
    controllers: [HealthController],
    providers: [HealthService],
    exports: [HealthService],
})
export class HealthModule {}
