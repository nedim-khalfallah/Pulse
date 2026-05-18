import { ConsoleLogger, Injectable, Scope } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemLog } from '../../logs/entities/system-log.entity';
import { TenantContextStore } from './tenant-context.store';

@Injectable({ scope: Scope.DEFAULT })
export class DbLogger extends ConsoleLogger {
    constructor(
        @InjectRepository(SystemLog)
        private readonly systemLogsRepository: Repository<SystemLog>,
    ) {
        super();
    }

    log(message: any, context?: string) {
        super.log(message, context);
        this.saveLog('info', message, context);
    }

    warn(message: any, context?: string) {
        super.warn(message, context);
        this.saveLog('warn', message, context);
    }

    error(message: any, stack?: string, context?: string) {
        super.error(message, stack, context);
        this.saveLog('error', message, context, stack);
    }

    private async saveLog(level: string, message: any, context?: string, stack?: string) {
        try {
            // Prevent infinite recursive logging loops from TypeORM operations
            if (
                context === 'TypeOrmModule' || 
                context === 'Connection' || 
                (typeof message === 'string' && (
                    message.includes('INSERT INTO "system_logs"') || 
                    message.includes('system_logs') || 
                    message.includes('SELECT')
                ))
            ) {
                return;
            }

            const clientId = TenantContextStore.getClientId() || 1;
            const msgStr = typeof message === 'object' ? JSON.stringify(message) : String(message);

            // Map logger contexts to standard system components
            let component = 'system';
            const ctxLower = (context || '').toLowerCase();
            if (ctxLower.includes('ingest') || ctxLower.includes('telemetry') || ctxLower.includes('mqtt') || ctxLower.includes('heartbeat')) {
                component = 'ingestion';
            } else if (ctxLower.includes('detect') || ctxLower.includes('rule') || ctxLower.includes('engine')) {
                component = 'detection';
            } else if (ctxLower.includes('alert') || ctxLower.includes('notify') || ctxLower.includes('notification')) {
                component = 'alerting';
            }

            const log = this.systemLogsRepository.create({
                clientId,
                level,
                component,
                message: msgStr,
                context: context ? { loggerContext: context } : null,
                stackTrace: stack || null,
            } as any);

            await this.systemLogsRepository.save(log);
        } catch (err) {
            // Silently absorb logging failures so system remains stable
        }
    }
}
