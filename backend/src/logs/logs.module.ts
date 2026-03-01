import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LogsController } from './logs.controller';
import { LogsService } from './logs.service';
import { SystemLog } from './entities/system-log.entity';
import { AuditLog } from './entities/audit-log.entity';

@Module({
    imports: [TypeOrmModule.forFeature([SystemLog, AuditLog])],
    controllers: [LogsController],
    providers: [LogsService],
    exports: [LogsService, TypeOrmModule], // Export TypeOrmModule so AuditLog repository is available
})
export class LogsModule { }
