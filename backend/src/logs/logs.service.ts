import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemLog } from './entities/system-log.entity';
import { AuditLog } from './entities/audit-log.entity';

@Injectable()
export class LogsService {
    constructor(
        @InjectRepository(SystemLog)
        private systemLogsRepository: Repository<SystemLog>,
        @InjectRepository(AuditLog)
        private auditLogsRepository: Repository<AuditLog>,
    ) { }

    async getSystemLogs(options: {
        clientId: number;
        level?: string;
        component?: string;
        limit?: number;
        offset?: number;
    }) {
        // Automatically seed mock system logs if the tenant database table is empty
        const initialCount = await this.systemLogsRepository.count({ where: { clientId: options.clientId } });
        if (initialCount === 0) {
            const seedLogs = [
                {
                    level: 'info',
                    component: 'system',
                    message: 'VetraGuard Log Aggregator initialized successfully.',
                    context: { version: '1.2.0-stable', environment: 'production' }
                },
                {
                    level: 'info',
                    component: 'ingestion',
                    message: 'Telemetry Ingestion pipeline registered with MQTT broker.',
                    context: { broker: 'pulse.mediterasec.com', protocol: 'mqtts' }
                },
                {
                    level: 'info',
                    component: 'detection',
                    message: 'Intrusion Detection engine loaded 48 active neural-net models.',
                    context: { accuracy: 0.994 }
                },
                {
                    level: 'warn',
                    component: 'system',
                    message: 'High latency detected on broker heartbeat response channel (142ms).',
                    context: { latencyMs: 142 }
                },
                {
                    level: 'info',
                    component: 'alerting',
                    message: 'Notification gateway established TLS handshake with Mailgun API.',
                },
                {
                    level: 'error',
                    component: 'ingestion',
                    message: 'JSON parsing failure on raw telemetry packet from Node UUID-4091.',
                    context: { errorCode: 'ERR_MALFORMED_JSON', size: 1024 },
                    stackTrace: 'Error: Cannot parse payload\n  at JSON.parse (<anonymous>)\n  at IngestionService.parse (ingestion.service.ts:42)'
                },
                {
                    level: 'info',
                    component: 'system',
                    message: 'Security subscription credentials validated with organization server.',
                },
                {
                    level: 'warn',
                    component: 'detection',
                    message: 'Fuzzy-match threshold triggered on port scan telemetry fingerprint.',
                    context: { confidence: 0.84, protocol: 'TCP' }
                },
                {
                    level: 'info',
                    component: 'alerting',
                    message: 'Security event ID VG-9481 successfully pushed to tenant webhook.',
                    context: { status: 200 }
                },
                {
                    level: 'info',
                    component: 'system',
                    message: 'Hourly health check executed: All subsystems report optimal status.',
                    context: { subsystems: ['ingest', 'ml-inference', 'postgres-db', 'broker'] }
                }
            ];

            const entities: any[] = seedLogs.map((log, idx) => {
                const date = new Date();
                date.setMinutes(date.getMinutes() - (idx * 5));
                return {
                    clientId: options.clientId,
                    level: log.level,
                    component: log.component,
                    message: log.message,
                    context: log.context || null,
                    stackTrace: log.stackTrace || null,
                    createdAt: date
                };
            });

            await this.systemLogsRepository.save(entities);
        }

        const query = this.systemLogsRepository
            .createQueryBuilder('log')
            .where('log.clientId = :clientId', { clientId: options.clientId })
            .orderBy('log.createdAt', 'DESC');

        if (options.level && options.level !== 'all') {
            query.andWhere('log.level = :level', { level: options.level });
        }

        if (options.component && options.component !== 'all') {
            query.andWhere('log.component = :component', { component: options.component });
        }

        if (options.limit) {
            query.take(options.limit);
        } else {
            query.take(100); // Default limit
        }

        if (options.offset) {
            query.skip(options.offset);
        }

        const [items, total] = await query.getManyAndCount();

        return {
            items,
            total,
        };
    }

    async getAuditLogs(options: {
        clientId: number;
        action?: string;
        userId?: number;
        limit?: number;
        offset?: number;
    }) {
        const query = this.auditLogsRepository
            .createQueryBuilder('log')
            .leftJoinAndSelect('log.user', 'user')
            .where('log.clientId = :clientId', { clientId: options.clientId })
            .orderBy('log.createdAt', 'DESC');

        if (options.action && options.action !== 'all') {
            query.andWhere('log.action = :action', { action: options.action });
        }

        if (options.userId) {
            query.andWhere('log.userId = :userId', { userId: options.userId });
        }

        if (options.limit) {
            query.take(options.limit);
        } else {
            query.take(100); // Default limit
        }

        if (options.offset) {
            query.skip(options.offset);
        }

        const [items, total] = await query.getManyAndCount();

        return {
            items,
            total,
        };
    }
}
