import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { Sensor } from '../../sensors/entities/sensor.entity';
import { SensorMetadata } from '../../sensors/entities/sensor-metadata.entity';
import { RegisterSensorDto } from '../../sensors/dto/register-sensor.dto';
import { TelemetryEvent } from '../../telemetry/entities/telemetry.entity';

@Injectable()
export class SuperAdminSensorsService {
    constructor(
        @InjectRepository(Sensor)
        private sensorsRepository: Repository<Sensor>,
        @InjectRepository(SensorMetadata)
        private metadataRepository: Repository<SensorMetadata>,
        @InjectRepository(TelemetryEvent)
        private telemetryRepository: Repository<TelemetryEvent>,
    ) { }

    /**
     * Find all sensors across all clients
     */
    async findAll(filters?: { clientId?: string; status?: string; type?: string }) {
        const where: any = { deletedAt: IsNull() };

        if (filters?.clientId) {
            where.clientId = filters.clientId;
        }
        if (filters?.status) {
            where.status = filters.status;
        }
        if (filters?.type) {
            where.sensorType = filters.type;
        }

        return this.sensorsRepository.find({
            where,
            relations: ['client', 'metadata'],
            order: { lastSeenAt: 'DESC' },
        });
    }

    /**
     * Find sensor with full details
     */
    async findOneWithDetails(id: number) {
        const sensor = await this.sensorsRepository.findOne({
            where: { id },
            relations: ['client', 'metadata'],
        });

        if (!sensor) {
            throw new NotFoundException(`Sensor with ID ${id} not found`);
        }

        return sensor;
    }

    /**
     * Register new sensor for any client
     */
    async register(registerSensorDto: RegisterSensorDto & { clientId: string }) {
        const sensor = this.sensorsRepository.create({
            clientId: registerSensorDto.clientId,
            serialNumber: registerSensorDto.serialNumber,
            hostname: registerSensorDto.hostname,
            sensorType: registerSensorDto.sensorType,
            ipAddress: registerSensorDto.ipAddress || null,
            macAddress: registerSensorDto.macAddress || null,
            status: 'active',
            lastSeenAt: new Date(),
        });

        const savedSensor = await this.sensorsRepository.save(sensor);

        // Save metadata if provided
        if (registerSensorDto.metadata) {
            const metadata = this.metadataRepository.create({
                sensorId: savedSensor.id,
                metadata: registerSensorDto.metadata,
            });
            await this.metadataRepository.save(metadata);
        }

        return savedSensor;
    }

    /**
     * Set sensor status
     */
    async setStatus(id: number, status: string) {
        const sensor = await this.sensorsRepository.findOne({ where: { id } });

        if (!sensor) {
            throw new NotFoundException(`Sensor with ID ${id} not found`);
        }

        sensor.status = status;
        await this.sensorsRepository.save(sensor);

        return { message: `Sensor ${status === 'active' ? 'enabled' : 'disabled'} successfully` };
    }

    /**
     * Soft delete sensor
     */
    async remove(id: number) {
        const sensor = await this.sensorsRepository.findOne({
            where: { id, deletedAt: IsNull() },
        });

        if (!sensor) {
            throw new NotFoundException(`Sensor with ID ${id} not found`);
        }

        sensor.deletedAt = new Date();
        await this.sensorsRepository.save(sensor);

        return { message: 'Sensor deleted successfully' };
    }

    /**
     * Get sensor-specific logs from TelemetryEvent repository
     */
    async getSensorLogs(sensorId: number, limit: number) {
        const events = await this.telemetryRepository.find({
            where: { sensorId },
            order: { receivedAt: 'DESC' },
            take: limit,
        });

        return events.map(e => ({
            id: Number(e.id),
            eventType: e.eventType,
            timestamp: e.eventTimestamp || e.receivedAt || new Date().toISOString(),
            payload: e.payload,
        }));
    }

    /**
     * Get overview statistics
     */
    async getOverviewStats() {
        try {
            const allSensors = await this.sensorsRepository.find({
                where: { deletedAt: IsNull() },
            });

            const byClient = await this.sensorsRepository.createQueryBuilder('sensor')
                .leftJoin('sensor.client', 'client')
                .select('client.id', 'clientId')
                .addSelect('client.name', 'clientName')
                .addSelect('COUNT(sensor.id)', 'total')
                // Cast to text to avoid ENUM errors (22P02) if checking for values not in the enum
                .addSelect(`SUM(CASE WHEN CAST(sensor.status AS TEXT) = 'online' OR CAST(sensor.status AS TEXT) = 'active' THEN 1 ELSE 0 END)`, 'online')
                .addSelect(`SUM(CASE WHEN CAST(sensor.status AS TEXT) = 'offline' OR CAST(sensor.status AS TEXT) = 'inactive' OR CAST(sensor.status AS TEXT) = 'decommissioned' THEN 1 ELSE 0 END)`, 'offline')
                .addSelect(`SUM(CASE WHEN CAST(sensor.status AS TEXT) = 'degraded' OR CAST(sensor.status AS TEXT) = 'maintenance' OR CAST(sensor.status AS TEXT) = 'error' OR CAST(sensor.status AS TEXT) = 'warning' THEN 1 ELSE 0 END)`, 'degraded')
                .groupBy('client.id')
                .addGroupBy('client.name')
                .getRawMany();
 
            return {
                total: allSensors.length,
                online: allSensors.filter(s => s.status === 'online' || s.status === 'active').length,
                offline: allSensors.filter(s => s.status === 'offline' || s.status === 'inactive' || s.status === 'decommissioned').length,
                degraded: allSensors.filter(s => s.status === 'degraded' || s.status === 'maintenance' || s.status === 'error' || s.status === 'warning').length,
                byType: {
                    host: allSensors.filter(s => s.sensorType === 'host').length,
                    network: allSensors.filter(s => s.sensorType === 'network').length,
                },
                byClient: byClient.map(c => ({
                    clientId: c.clientId,
                    clientName: c.clientName,
                    total: +c.total,
                    online: +c.online,
                    offline: +c.offline,
                    degraded: +c.degraded,
                })),
            };
        } catch (error) {
            console.error('Error in getOverviewStats:', error);
            throw error;
        }
    }
}
