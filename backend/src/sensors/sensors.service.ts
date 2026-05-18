import { Injectable, UnauthorizedException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, MoreThanOrEqual } from 'typeorm';
import { Sensor } from './entities/sensor.entity';
import { SensorMetadata } from './entities/sensor-metadata.entity';
import { RegisterSensorDto } from './dto/register-sensor.dto';
import { AutoRegisterSensorDto } from './dto/auto-register-sensor.dto';
import { Client } from '../clients/entities/client.entity';
import { TelemetryEvent } from '../telemetry/entities/telemetry.entity';

@Injectable()
export class SensorsService {
    private readonly logger = new Logger(SensorsService.name);

    constructor(
        @InjectRepository(Sensor)
        private sensorsRepository: Repository<Sensor>,
        @InjectRepository(SensorMetadata)
        private metadataRepository: Repository<SensorMetadata>,
        @InjectRepository(Client)
        private clientsRepository: Repository<Client>,
        @InjectRepository(TelemetryEvent)
        private telemetryRepository: Repository<TelemetryEvent>,
    ) { }

    /**
     * Auto-register a sensor using client API key (no JWT required)
     */
    async autoRegister(apiKey: string, dto: AutoRegisterSensorDto, ipAddress: string) {
        // 1. Find client by API key, including pricingPlan relation
        const client = await this.clientsRepository.findOne({
            where: { apiKey, deletedAt: IsNull() },
            relations: ['pricingPlan']
        });

        if (!client) {
            this.logger.warn(`Invalid API key used from IP: ${ipAddress}`);
            throw new UnauthorizedException('Invalid API key');
        }

        // Verify client slug matches
        if (client.slug !== dto.clientSlug) {
            this.logger.warn(`Client slug mismatch: expected ${client.slug}, got ${dto.clientSlug}`);
            throw new BadRequestException('Client slug does not match API key');
        }

        // 2. Check quota (soft limit - alert only, never block)
        const sensorCount = await this.sensorsRepository.count({ where: { clientId: client.id, deletedAt: IsNull() } });

        const overrides = client.customPlanOverrides || {};
        const plan = (client.pricingPlan || {}) as any;
        const maxSensors = overrides.maxSensors ?? client.maxSensors ?? plan.sensors ?? 10;

        if (sensorCount >= maxSensors) {
            // Log quota exceeded but allow registration
            this.logger.warn(
                `Sensor quota exceeded for client ${client.slug}: ${sensorCount}/${maxSensors}. ` +
                `Allowing registration of ${dto.serialNumber} (soft limit).`
            );
            // TODO: Create system alert for super admin dashboard
        }

        // 3. Register the sensor
        const registerDto: RegisterSensorDto = {
            serialNumber: dto.serialNumber,
            hostname: dto.hostname,
            sensorType: dto.sensorType as any,
            ipAddress: dto.ipAddress,
            macAddress: dto.macAddress,
            softwareVersion: dto.softwareVersion,
            metadata: dto.metadata,
        };

        const sensor = await this.register(client.id, registerDto);

        return {
            status: 'registered',
            sensorId: sensor.id,
            clientId: client.id,
            clientSlug: client.slug,
            quotaStatus: sensorCount >= maxSensors ? 'exceeded' : 'ok',
            message: 'Sensor registered successfully'
        };
    }

    /**
     * Find all sensors for a specific client
     */
    async findAll(clientId: string, status?: string): Promise<any[]> {
        const where: any = { clientId, deletedAt: IsNull() };
        if (status) {
            where.status = status;
        }
        const sensors = await this.sensorsRepository.find({
            where,
            relations: ['metadata'],
            order: { lastSeenAt: 'DESC' },
        });

        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);

        return Promise.all(
            sensors.map(async (sensor) => {
                const eventsToday = await this.telemetryRepository.count({
                    where: {
                        sensorId: sensor.id,
                        receivedAt: MoreThanOrEqual(todayStart),
                    }
                });
                return {
                    ...sensor,
                    eventsToday,
                };
            })
        );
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
     * Find a sensor by its serial number, checking with/without prefix
     */
    async findOneBySerialNumber(serialNumber: string): Promise<Sensor | null> {
        let sensor = await this.sensorsRepository.findOne({
            where: { serialNumber, deletedAt: IsNull() }
        });
        if (!sensor && !serialNumber.startsWith('pulse-agent-')) {
            sensor = await this.sensorsRepository.findOne({
                where: { serialNumber: `pulse-agent-${serialNumber}`, deletedAt: IsNull() }
            });
        }
        return sensor;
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

        // Calculate events today since midnight
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);

        const eventsToday = await this.telemetryRepository.count({
            where: {
                sensorId: id,
                receivedAt: MoreThanOrEqual(todayStart),
            }
        });

        return { 
            ...sensor, 
            metadata: metadata?.metadata,
            eventsToday
        };
    }

    /**
     * Get status counts for a specific client's sensors
     */
    async getStatusCounts(clientId: string) {
        const [sensors, client] = await Promise.all([
            this.sensorsRepository.find({
                where: { clientId, deletedAt: IsNull() }
            }),
            this.clientsRepository.findOne({
                where: { id: clientId as any, deletedAt: IsNull() },
                relations: ['pricingPlan']
            })
        ]);

        const overrides = client?.customPlanOverrides || {};
        const plan = (client?.pricingPlan || {}) as any;
        const maxSensors = overrides.maxSensors ?? client?.maxSensors ?? plan.sensors ?? 10;

        const counts = {
            active: sensors.filter(s => s.status === 'active').length,
            inactive: sensors.filter(s => s.status === 'inactive' || s.status === 'decommissioned').length,
            maintenance: sensors.filter(s => s.status === 'maintenance' || s.status === 'error' || s.status === 'warning').length,
            total: sensors.length,
            maxSensors: maxSensors,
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

    /**
     * Enable or disable a sensor - validates client ownership
     */
    async setStatus(clientId: string, id: number, status: 'active' | 'inactive'): Promise<Sensor> {
        const sensor = await this.sensorsRepository.findOne({
            where: { id, clientId, deletedAt: IsNull() },
        });
        if (!sensor) {
            throw new BadRequestException(`Sensor with ID ${id} not found`);
        }
        sensor.status = status;
        return this.sensorsRepository.save(sensor);
    }

    /**
     * Soft-delete a sensor - validates client ownership
     */
    async remove(clientId: string, id: number): Promise<void> {
        const sensor = await this.sensorsRepository.findOne({
            where: { id, clientId, deletedAt: IsNull() },
        });
        if (!sensor) {
            throw new BadRequestException(`Sensor with ID ${id} not found`);
        }
        sensor.deletedAt = new Date();
        sensor.status = 'decommissioned';
        await this.sensorsRepository.save(sensor);
    }
}

