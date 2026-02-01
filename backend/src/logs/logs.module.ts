import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SystemLog } from './entities/system-log.entity';
import { AuditLog } from './entities/audit-log.entity';
import { LogsController } from './logs.controller';
import { LogsService } from './logs.service';

@Module({
    imports: [
        TypeOrmModule.forFeature([SystemLog, AuditLog]),
    ],
    controllers: [LogsController],
    providers: [LogsService],
    exports: [LogsService],
})
export class LogsModule { }
