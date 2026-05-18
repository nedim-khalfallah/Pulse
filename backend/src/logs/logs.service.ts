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
