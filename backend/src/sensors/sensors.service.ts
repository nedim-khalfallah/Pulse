import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { Sensor } from './entities/sensor.entity';
import { SensorMetadata } from './entities/sensor-metadata.entity';
import { RegisterSensorDto } from './dto/register-sensor.dto';

@Injectable()
export class SensorsService {
    constructor(
        @InjectRepository(Sensor)
        private sensorsRepository: Repository<Sensor>,
        @InjectRepository(SensorMetadata)
        private metadataRepository: Repository<SensorMetadata>,
    ) { }

    /**
     * Find all sensors for a specific client
     */
    async findAll(clientId: string, status?: string): Promise<Sensor[]> {
        const where: any = { clientId, deletedAt: IsNull() };
        if (status) {
            where.status = status;
        }
        return this.sensorsRepository.find({
            where,
            order: { lastSeenAt: 'DESC' },
        });
    }

    /**
     * Find a specific sensor, ensuring it belongs to the client
     */
    async findOne(clientId: string, id: number): Promise<Sensor | null> {
        return this.sensorsRepository.findOne({
            where: { id, clientId, deletedAt: IsNull() },
        });
    }

    /**
     * Get sensor with metadata, ensuring client ownership
     */
    async getSensorWithMetadata(clientId: string, id: number) {
        const sensor = await this.findOne(clientId, id);
        if (!sensor) {
            return null;
        }
        const metadata = await this.metadataRepository.findOne({ where: { sensorId: id } });
        return { ...sensor, metadata: metadata?.metadata };
    }

    /**
     * Get status counts for a specific client's sensors
     */
    async getStatusCounts(clientId: string) {
        const sensors = await this.sensorsRepository.find({
            where: { clientId, deletedAt: IsNull() }
        });
        const counts = {
            active: sensors.filter(s => s.status === 'active').length,
            inactive: sensors.filter(s => s.status === 'inactive').length,
            maintenance: sensors.filter(s => s.status === 'maintenance').length,
            total: sensors.length,
        };
        return counts;
    }

    /**
     * Register a new sensor for a specific client
     */
    async register(clientId: string, registerDto: RegisterSensorDto): Promise<Sensor> {
        let sensor = await this.sensorsRepository.findOne({
            where: { serialNumber: registerDto.serialNumber },
        });

        if (sensor) {
            // Update existing sensor (verify it belongs to this client)
            if (sensor.clientId !== clientId) {
                throw new Error('Sensor belongs to a different client');
            }
            sensor.hostname = registerDto.hostname;
            sensor.ipAddress = registerDto.ipAddress || null;
            sensor.macAddress = registerDto.macAddress || null;
            sensor.softwareVersion = registerDto.softwareVersion || null;
            sensor.lastSeenAt = new Date();
            if (sensor.status === 'decommissioned') {
                sensor.status = 'active';
            }
        } else {
            // Create new sensor for this client
            sensor = this.sensorsRepository.create({
                ...registerDto,
                clientId,
                status: 'active',
                lastSeenAt: new Date(),
            });
        }

        const savedSensor = await this.sensorsRepository.save(sensor);

        if (registerDto.metadata) {
            let metadata = await this.metadataRepository.findOne({
                where: { sensorId: savedSensor.id },
            });
            if (metadata) {
                metadata.metadata = { ...metadata.metadata, ...registerDto.metadata };
            } else {
                metadata = this.metadataRepository.create({
                    sensorId: savedSensor.id,
                    metadata: registerDto.metadata,
                });
            }
            await this.metadataRepository.save(metadata);
        }

        return savedSensor;
    }

    /**
     * Sensor heartbeat - validates client ownership
     */
    async heartbeat(clientId: string, id: number, ipAddress?: string): Promise<void> {
        const sensor = await this.sensorsRepository.findOne({
            where: { id, clientId }
        });
        if (sensor) {
            sensor.lastHeartbeatAt = new Date();
            sensor.lastSeenAt = new Date();
            sensor.status = 'active';
            if (ipAddress) sensor.ipAddress = ipAddress;
            await this.sensorsRepository.save(sensor);
        }
    }
}

