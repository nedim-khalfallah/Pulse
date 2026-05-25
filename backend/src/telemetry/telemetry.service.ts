import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { TelemetryEvent } from './entities/telemetry.entity';
import { CreateTelemetryBatchDto } from './dto/create-telemetry-batch.dto';
import { Sensor } from '../sensors/entities/sensor.entity';
import { Alert } from '../alerts/entities/alert.entity';

@Injectable()
export class TelemetryService {
    constructor(
        @InjectRepository(TelemetryEvent)
        private telemetryRepository: Repository<TelemetryEvent>,
        @InjectRepository(Sensor)
        private sensorsRepository: Repository<Sensor>,
        @InjectRepository(Alert)
        private alertsRepository: Repository<Alert>,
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

    private async resolveSensor(clientId: string, body: any): Promise<Sensor> {
        const serialNumber = body.serialNumber || body.sensorSerialNumber || body.sensor_serial_number;
        if (!serialNumber) {
            throw new BadRequestException('serialNumber or sensorSerialNumber is required');
        }

        let sensor = await this.sensorsRepository.findOne({
            where: { serialNumber, clientId, deletedAt: IsNull() }
        });

        if (!sensor && !serialNumber.startsWith('pulse-agent-')) {
            sensor = await this.sensorsRepository.findOne({
                where: { serialNumber: `pulse-agent-${serialNumber}`, clientId, deletedAt: IsNull() }
            });
        }

        if (!sensor) {
            throw new NotFoundException(`Sensor with serial number ${serialNumber} not found for this client`);
        }

        return sensor;
    }

    async handleTamperAlert(clientId: string, body: any) {
        const sensor = await this.resolveSensor(clientId, body);

        // Save to telemetry logs
        const telemetryEvent = this.telemetryRepository.create({
            sensorId: sensor.id,
            batchId: 0,
            eventType: 'tamper',
            payload: body,
            eventTimestamp: new Date(),
            receivedAt: new Date(),
        });
        await this.telemetryRepository.save(telemetryEvent);

        // Inject alert into alerts pipeline
        const alert = this.alertsRepository.create({
            sensorId: sensor.id,
            clientId: clientId,
            severity: 'critical',
            currentState: 'new',
            title: 'Unauthorized attempt to disable VetraGuard sensor blocked.',
            description: 'An unauthorized attempt to tamper with the VetraGuard agent (Pulse service, configuration, registry, or watchdog) was detected and blocked.',
            context: {
                confidence: 95,
                eventType: 'tamper',
                details: body,
                detection_source: 'self_protection',
            },
            detectedAt: new Date(),
        });
        
        return this.alertsRepository.save(alert);
    }

    async handleCanaryAlert(clientId: string, body: any) {
        const sensor = await this.resolveSensor(clientId, body);

        // Save to telemetry logs
        const telemetryEvent = this.telemetryRepository.create({
            sensorId: sensor.id,
            batchId: 0,
            eventType: 'canary',
            payload: body,
            eventTimestamp: new Date(),
            receivedAt: new Date(),
        });
        await this.telemetryRepository.save(telemetryEvent);

        // Inject alert into alerts pipeline
        const alert = this.alertsRepository.create({
            sensorId: sensor.id,
            clientId: clientId,
            severity: 'critical',
            currentState: 'new',
            title: 'Ransomware Canary Modification Detected',
            description: 'A ransomware canary bait file was modified, written to, or deleted by an unverified process, indicating active ransomware encryption.',
            context: {
                confidence: 98,
                eventType: 'canary',
                details: body,
                detection_source: 'canary_files',
            },
            detectedAt: new Date(),
        });

        return this.alertsRepository.save(alert);
    }

    async handleDeceptionAlert(clientId: string, body: any) {
        const sensor = await this.resolveSensor(clientId, body);

        // Save to telemetry logs
        const telemetryEvent = this.telemetryRepository.create({
            sensorId: sensor.id,
            batchId: 0,
            eventType: 'deception',
            payload: body,
            eventTimestamp: new Date(),
            receivedAt: new Date(),
        });
        await this.telemetryRepository.save(telemetryEvent);

        // Inject alert into alerts pipeline
        const alert = this.alertsRepository.create({
            sensorId: sensor.id,
            clientId: clientId,
            severity: 'critical',
            currentState: 'new',
            title: 'Suspicious Decoy Honey Token Read',
            description: 'A decoy credentials file (Honey Token) was accessed by an unauthorized process, indicating active credential harvesting or reconnaissance.',
            context: {
                confidence: 100,
                eventType: 'deception',
                details: body,
                detection_source: 'honey_tokens',
            },
            detectedAt: new Date(),
        });

        return this.alertsRepository.save(alert);
    }
}
