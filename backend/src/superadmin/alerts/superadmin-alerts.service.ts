import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { Alert } from '../../alerts/entities/alert.entity';

@Injectable()
export class SuperAdminAlertsService {
    constructor(
        @InjectRepository(Alert)
        private alertsRepository: Repository<Alert>,
    ) { }

    async findAll(options: {
        clientId?: string;
        severity?: string;
        status?: string;
        limit?: number;
        offset?: number;
    }) {
        const query = this.alertsRepository.createQueryBuilder('alert')
            .leftJoinAndSelect('alert.client', 'client')
            .leftJoinAndSelect('alert.sensor', 'sensor')
            .orderBy('alert.detectedAt', 'DESC');

        if (options.clientId) {
            query.andWhere('alert.clientId = :clientId', { clientId: options.clientId });
        }

        if (options.severity) {
            query.andWhere('alert.severity = :severity', { severity: options.severity });
        }

        if (options.status) {
            query.andWhere('alert.currentState = :status', { status: options.status });
        }

        if (options.limit) {
            query.take(options.limit);
        }

        if (options.offset) {
            query.skip(options.offset);
        }

        const [items, total] = await query.getManyAndCount();

        return { items, total };
    }

    async getStats() {
        const stats = await this.alertsRepository.createQueryBuilder('alert')
            .select('alert.severity')
            .addSelect('COUNT(alert.id)', 'count')
            .groupBy('alert.severity')
            .getRawMany();

        const byClient = await this.alertsRepository.createQueryBuilder('alert')
            .leftJoin('alert.client', 'client')
            .select('client.id', 'clientId')
            .addSelect('client.name', 'clientName')
            .addSelect('COUNT(alert.id)', 'count')
            .groupBy('client.id')
            .addGroupBy('client.name')
            .getRawMany();

        return {
            bySeverity: stats,
            byClient: byClient,
        };
    }

    async delete(id: number): Promise<void> {
        const alert = await this.alertsRepository.findOne({ where: { id } });
        if (!alert) {
            throw new Error(`Alert with ID ${id} not found`);
        }
        await this.alertsRepository.delete(id);
    }
}
