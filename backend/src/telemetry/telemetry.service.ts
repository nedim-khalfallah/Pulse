import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TelemetryEvent } from './entities/telemetry.entity';
import { CreateTelemetryBatchDto } from './dto/create-telemetry-batch.dto';

@Injectable()
export class TelemetryService {
    constructor(
        @InjectRepository(TelemetryEvent)
        private telemetryRepository: Repository<TelemetryEvent>,
    ) { }

    async findAll(sensorId?: number, limit: number = 50): Promise<TelemetryEvent[]> {
        const where: any = {};
        if (sensorId) {
            where.sensorId = sensorId;
        }
        return this.telemetryRepository.find({
            where,
            order: { receivedAt: 'DESC' },
            take: limit,
        });
    }

    async findBySensor(sensorId: number, limit: number = 50): Promise<TelemetryEvent[]> {
        return this.telemetryRepository.find({
            where: { sensorId },
            order: { receivedAt: 'DESC' },
            take: limit,
        });
    }

    async ingestBatch(createBatchDto: CreateTelemetryBatchDto, sensorId: number) {
        const events = createBatchDto.events.map(e => this.telemetryRepository.create({
            sensorId,
            batchId: createBatchDto.batchSequence,
            eventType: e.eventType,
            payload: e.payload,
            eventTimestamp: e.eventTimestamp,
            receivedAt: new Date(),
        }));

        return this.telemetryRepository.save(events);
    }
}
