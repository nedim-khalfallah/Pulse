import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TelemetryEvent } from '../../telemetry/entities/telemetry.entity';

@Injectable()
export class SuperAdminLogsService {
    constructor(
        @InjectRepository(TelemetryEvent)
        private logsRepository: Repository<TelemetryEvent>,
    ) { }

    async findAll(options: {
        clientId?: string;
        eventType?: string;
        limit?: number;
        offset?: number;
        startDate?: string;
        endDate?: string;
    }) {
        const query = this.logsRepository.createQueryBuilder('log')
            .leftJoinAndSelect('log.sensor', 'sensor')
            .leftJoinAndSelect('sensor.client', 'client')
            .orderBy('log.eventTimestamp', 'DESC');

        if (options.clientId) {
            query.andWhere('client.id = :clientId', { clientId: options.clientId });
        }

        if (options.eventType) {
            query.andWhere('log.eventType = :eventType', { eventType: options.eventType });
        }

        if (options.startDate) {
            query.andWhere('log.eventTimestamp >= :startDate', { startDate: new Date(options.startDate) });
        }

        if (options.endDate) {
            query.andWhere('log.eventTimestamp <= :endDate', { endDate: new Date(options.endDate) });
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

        // Map to flat structure for frontend convenience if needed
        const mappedItems = items.map(item => ({
            id: item.id,
            eventType: item.eventType,
            timestamp: item.eventTimestamp,
            payload: item.payload,
            sensor: {
                id: item.sensor.id,
                hostname: item.sensor.hostname,
            },
            client: {
                id: item.sensor.client.id,
                name: item.sensor.client.name,
            },
        }));

        return { items: mappedItems, total };
    }

    async getStats() {
        const byType = await this.logsRepository.createQueryBuilder('log')
            .select('log.eventType', 'eventType')
            .addSelect('COUNT(log.id)', 'count')
            .groupBy('log.eventType')
            .getRawMany();

        const byClient = await this.logsRepository.createQueryBuilder('log')
            .leftJoin('log.sensor', 'sensor')
            .leftJoin('sensor.client', 'client')
            .select('client.id', 'clientId')
            .addSelect('client.name', 'clientName')
            .addSelect('COUNT(log.id)', 'count')
            .groupBy('client.id')
            .addGroupBy('client.name')
            .getRawMany();

        return {
            byType,
            byClient,
        };
    }
}
