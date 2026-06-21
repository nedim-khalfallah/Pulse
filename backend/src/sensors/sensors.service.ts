import { Injectable, UnauthorizedException, BadRequestException, Logger, HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, MoreThanOrEqual, DataSource } from 'typeorm';
import { Sensor } from './entities/sensor.entity';
import { SensorMetadata } from './entities/sensor-metadata.entity';
import { RegisterSensorDto } from './dto/register-sensor.dto';
import { AutoRegisterSensorDto } from './dto/auto-register-sensor.dto';
import { PatchSensorDto } from './dto/patch-sensor.dto';
import { Client } from '../clients/entities/client.entity';
import { TelemetryEvent } from '../telemetry/entities/telemetry.entity';
import { AgentVersionConfig } from '../agents/entities/agent-version-config.entity';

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
        @InjectRepository(AgentVersionConfig)
        private versionConfigRepository: Repository<AgentVersionConfig>,
        private dataSource: DataSource,
    ) { }

    get sensorRepo() {
        return this.sensorsRepository;
    }

    /**
     * Compare two semver strings. Returns true if sensorVersion is strictly
     * less than latestVersion (i.e. the sensor needs an update).
     */
    private isOutdated(sensorVersion: string | null | undefined, latestVersion: string): boolean {
        if (!sensorVersion) return false;
        try {
            const parse = (v: string) => v.replace(/^v/, '').split('.').map(Number);
            const [sM, sm, sp] = parse(sensorVersion);
            const [lM, lm, lp] = parse(latestVersion);
            if (sM !== lM) return sM < lM;
            if (sm !== lm) return sm < lm;
            return sp < lp;
        } catch {
            return false;
        }
    }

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

        // Verify subscription status
        if (client.isActive === false || client.subscriptionStatus === 'suspended' || client.subscriptionStatus === 'cancelled') {
            this.logger.warn(`Registration rejected for client ${client.slug} due to inactive subscription: status=${client.subscriptionStatus}`);
            throw new HttpException('Payment Required: Subscription is inactive or suspended', HttpStatus.PAYMENT_REQUIRED);
        }

        if (client.subscriptionStatus === 'grace_period') {
            this.logger.warn(`Registration allowed with warning: Client ${client.slug} is in grace period`);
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

        // Fetch the published latest version once — used to compute updateAvailable per sensor
        const versionConfig = await this.versionConfigRepository.findOne({ where: { id: 'current' } });
        const latestVersion = versionConfig?.latestVersion ?? null;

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
                const updateAvailable = latestVersion
                    ? this.isOutdated(sensor.agentVersion, latestVersion)
                    : false;
                return {
                    ...sensor,
                    eventsToday,
                    updateAvailable,
                    latestVersion,
                    releaseNotes: versionConfig?.releaseNotes ?? null,
                    isMandatory: versionConfig?.isMandatory ?? false,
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

        const versionConfig = await this.versionConfigRepository.findOne({ where: { id: 'current' } });
        const latestVersion = versionConfig?.latestVersion ?? null;
        const updateAvailable = latestVersion ? this.isOutdated(sensor.agentVersion, latestVersion) : false;

        return {
            ...sensor,
            metadata: metadata?.metadata,
            eventsToday,
            updateAvailable,
            latestVersion,
            releaseNotes: versionConfig?.releaseNotes ?? null,
            isMandatory: versionConfig?.isMandatory ?? false,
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
     * Sensor heartbeat - validates client ownership and subscription status
     */
    async heartbeat(clientId: string, id: number, ipAddress?: string): Promise<any> {
        const client = await this.sensorsRepository.manager.getRepository(Client).findOne({
            where: { id: clientId, deletedAt: IsNull() }
        });

        if (!client) {
            throw new BadRequestException(`Client with ID ${clientId} not found`);
        }

        const sensor = await this.sensorsRepository.findOne({
            where: { id, clientId }
        });
        if (!sensor) {
            throw new BadRequestException(`Sensor with ID ${id} not found`);
        }

        if (client.isActive === false || client.subscriptionStatus === 'suspended') {
            sensor.status = 'suspended';
            sensor.lastHeartbeatAt = new Date();
            sensor.lastSeenAt = new Date();
            if (ipAddress) sensor.ipAddress = ipAddress;
            await this.sensorsRepository.save(sensor);
            return { suspended: true, message: 'Your organization\'s subscription is suspended. Contact support@mediterasec.com.' };
        }

        if (client.subscriptionStatus === 'cancelled') {
            sensor.status = 'decommissioned';
            sensor.lastHeartbeatAt = new Date();
            sensor.lastSeenAt = new Date();
            if (ipAddress) sensor.ipAddress = ipAddress;
            await this.sensorsRepository.save(sensor);
            return { decommissioned: true };
        }

        if (client.subscriptionStatus === 'grace_period') {
            let daysRemaining = 0;
            if (client.gracePeriodEndsAt) {
                const msLeft = client.gracePeriodEndsAt.getTime() - new Date().getTime();
                daysRemaining = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
            }
            sensor.lastHeartbeatAt = new Date();
            sensor.lastSeenAt = new Date();
            sensor.status = 'active';
            if (ipAddress) sensor.ipAddress = ipAddress;
            await this.sensorsRepository.save(sensor);
            return { status: 'ok', message: 'Heartbeat received', gracePeriod: true, daysRemaining };
        }

        sensor.lastHeartbeatAt = new Date();
        sensor.lastSeenAt = new Date();
        sensor.status = 'active';
        if (ipAddress) sensor.ipAddress = ipAddress;
        await this.sensorsRepository.save(sensor);

        return { status: 'ok', message: 'Heartbeat received' };
    }

    /**
     * Enable or disable a sensor - validates client ownership
     */
    async setStatus(clientId: string, id: number, status: string): Promise<Sensor> {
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
     * Update sensor settings - validates client ownership
     */
    async updateSettings(sensor: Sensor): Promise<Sensor> {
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

    /**
     * Get paginated audit log for a sensor
     */
    async getAuditLog(clientId: string, id: number, page = 1, limit = 50) {
        const sensor = await this.findOne(clientId, id);
        if (!sensor) {
            throw new NotFoundException(`Sensor ${id} not found`);
        }

        const offset = (page - 1) * limit;

        const [logs, total] = await Promise.all([
            this.dataSource.query(
                `SELECT event_type as "eventType", event_data as "eventData", occurred_at as "occurredAt"
                 FROM sensor_audit_logs 
                 WHERE sensor_id = $1 
                 ORDER BY occurred_at DESC 
                 LIMIT $2 OFFSET $3`,
                [sensor.serialNumber, limit, offset]
            ),
            this.dataSource.query(
                `SELECT COUNT(*)::int as count FROM sensor_audit_logs WHERE sensor_id = $1`,
                [sensor.serialNumber]
            )
        ]);

        return {
            data: logs,
            total: total[0]?.count || 0,
            page,
            limit,
        };
    }

    /**
     * Patch sensor properties (e.g. endpointProfile)
     */
    async patch(id: number, dto: PatchSensorDto, clientId: string, userId?: number): Promise<Sensor> {
        const sensor = await this.sensorsRepository.findOne({
            where: { id, clientId, deletedAt: IsNull() },
        });
        if (!sensor) {
            throw new NotFoundException(`Sensor ${id} not found`);
        }

        if (dto.endpointProfile !== undefined) {
            sensor.endpointProfile = dto.endpointProfile;
        }

        const savedSensor = await this.sensorsRepository.save(sensor);

        // Audit log in database
        try {
            await this.dataSource.query(
                `INSERT INTO audit_logs (client_id, user_id, action, resource, method, path, status_code, result, request_body)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                [
                    clientId ? +clientId : null,
                    userId || null,
                    'update_sensor_profile',
                    'sensors',
                    'PATCH',
                    `/api/sensors/${id}`,
                    200,
                    'success',
                    JSON.stringify(dto)
                ]
            );
        } catch (e) {
            this.logger.warn(`Failed to write manual audit log: ${e.message}`);
        }

        return savedSensor;
    }
}

