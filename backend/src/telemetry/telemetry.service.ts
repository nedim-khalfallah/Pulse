import { Injectable, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { TelemetryEvent } from './entities/telemetry.entity';
import { CreateTelemetryBatchDto } from './dto/create-telemetry-batch.dto';
import { Sensor } from '../sensors/entities/sensor.entity';
import { Alert } from '../alerts/entities/alert.entity';
import { ClientExclusion } from '../exclusions/entities/exclusion.entity';

@Injectable()
export class TelemetryService {
    private readonly logger = new Logger('TelemetryService');

    constructor(
        @InjectRepository(TelemetryEvent)
        private telemetryRepository: Repository<TelemetryEvent>,
        @InjectRepository(Sensor)
        private sensorsRepository: Repository<Sensor>,
        @InjectRepository(Alert)
        private alertsRepository: Repository<Alert>,
        @InjectRepository(ClientExclusion)
        private exclusionsRepository: Repository<ClientExclusion>,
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

    private evaluateCondition(event: any, cond: any): boolean {
        if (!cond || typeof cond !== 'object') return false;

        const groupOp = cond.operator || cond.group_operator;
        if (groupOp && typeof groupOp === 'string' && ['and', 'or', 'not'].includes(groupOp.toLowerCase())) {
            const op = groupOp.toLowerCase();
            const subConds = cond.conditions;
            if (!Array.isArray(subConds)) return false;

            if (op === 'and') {
                if (subConds.length === 0) return false;
                return subConds.every(c => this.evaluateCondition(event, c));
            } else if (op === 'or') {
                if (subConds.length === 0) return false;
                return subConds.some(c => this.evaluateCondition(event, c));
            } else if (op === 'not') {
                if (subConds.length === 0) return true;
                if (subConds.length === 1) return !this.evaluateCondition(event, subConds[0]);
                return !subConds.every(c => this.evaluateCondition(event, c));
            }
        }

        const field = cond.field;
        let operator = cond.operator;
        const value = cond.value;

        if (!field || !operator) return false;

        operator = operator.toLowerCase();

        // Support field aliases
        let eventValue = event[field];
        if (eventValue === undefined || eventValue === null) {
            if (field === 'command_line') eventValue = event.cmdline || event.CommandLine || event.command_line;
            else if (field === 'cmdline') eventValue = event.command_line || event.CommandLine || event.cmdline;
            else if (field === 'process_name') eventValue = event.Image ? event.Image.split('\\').pop() : (event.process_path ? event.process_path.split('\\').pop() : undefined);
            else if (field === 'process_path') eventValue = event.Image || event.process_path;
            else if (field === 'filepath') eventValue = event.filepath || event.file_path;
            else if (field === 'file_path') eventValue = event.filepath || event.file_path;
        }

        if (operator === 'exists') {
            return eventValue !== undefined && eventValue !== null;
        }

        if (eventValue === undefined || eventValue === null || value === undefined || value === null) {
            if (operator === 'equals' || operator === '==') {
                return eventValue === value;
            }
            if (operator === 'not_equals' || operator === '!=') {
                return eventValue !== value;
            }
            return false;
        }

        const evStr = String(eventValue).toLowerCase();
        const valStr = String(value).toLowerCase();

        switch (operator) {
            case 'equals':
            case '==':
                return evStr === valStr;
            case 'not_equals':
            case '!=':
                return evStr !== valStr;
            case 'contains':
                return evStr.includes(valStr);
            case 'not_contains':
                return !evStr.includes(valStr);
            case 'starts_with':
                return evStr.startsWith(valStr);
            case 'ends_with':
                return evStr.endsWith(valStr);
            case 'in':
            case 'in_list':
                if (Array.isArray(value)) {
                    return value.map(v => String(v).toLowerCase()).includes(evStr);
                }
                return false;
            case 'wildcard':
                const pattern = '^' + valStr.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$';
                return new RegExp(pattern).test(evStr);
            default:
                return false;
        }
    }

    private async shouldFilterEvent(clientId: string, sensorId: number, eventPayload: any): Promise<boolean> {
        try {
            const clientIdNum = parseInt(clientId, 10);
            if (isNaN(clientIdNum)) return false;

            const exclusions = await this.exclusionsRepository.createQueryBuilder('exclusion')
                .where('(exclusion.clientId = :clientId OR exclusion.clientId IS NULL)', { clientId: clientIdNum })
                .andWhere('(exclusion.sensorId = :sensorId OR exclusion.sensorId IS NULL)', { sensorId })
                .andWhere('exclusion.isEnabled = true')
                .andWhere('(exclusion.expiresAt IS NULL OR exclusion.expiresAt > NOW())')
                .getMany();

            return exclusions.some(excl => this.evaluateCondition(eventPayload, excl.conditions));
        } catch (e) {
            this.logger.error(`Error checking exclusions in backend: ${e}`);
            return false;
        }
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

        if (await this.shouldFilterEvent(clientId, sensor.id, body)) {
            this.logger.log(`Excluding tamper alert for client ${clientId} based on exclusion match.`);
            return;
        }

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

        if (await this.shouldFilterEvent(clientId, sensor.id, body)) {
            this.logger.log(`Excluding canary alert for client ${clientId} based on exclusion match.`);
            return;
        }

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

        if (await this.shouldFilterEvent(clientId, sensor.id, body)) {
            this.logger.log(`Excluding deception alert for client ${clientId} based on exclusion match.`);
            return;
        }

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
