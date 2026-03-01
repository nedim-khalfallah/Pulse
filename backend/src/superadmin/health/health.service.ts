import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThanOrEqual, In } from 'typeorm';
import { Sensor } from '../../sensors/entities/sensor.entity';
import { TelemetryEvent } from '../../telemetry/entities/telemetry.entity';
import { Alert } from '../../alerts/entities/alert.entity';

export interface HealthMetrics {
    status: 'healthy' | 'degraded' | 'critical';
    timestamp: Date;
    database: {
        status: 'connected' | 'disconnected';
        responseTime: number;
    };
    sensors: {
        total: number;
        active: number;
        inactive: number;
        lastUpdate: Date | null;
    };
    alerts: {
        last24h: number;
        lastHour: number;
        criticalOpen: number;
    };
    telemetry: {
        last24h: number;
        lastHour: number;
        processingRate: number;
    };
    system: {
        uptime: number;
        memoryUsage: {
            used: number;
            total: number;
            percentage: number;
        };
        cpuUsage: number;
    };
}

@Injectable()
export class HealthService {
    private readonly logger = new Logger(HealthService.name);

    constructor(
        @InjectRepository(Sensor)
        private sensorsRepository: Repository<Sensor>,
        @InjectRepository(TelemetryEvent)
        private telemetryRepository: Repository<TelemetryEvent>,
        @InjectRepository(Alert)
        private alertsRepository: Repository<Alert>,
    ) { }

    async getHealthMetrics(): Promise<HealthMetrics> {
        const [
            databaseHealth,
            sensorsHealth,
            alertsHealth,
            telemetryHealth,
            systemHealth
        ] = await Promise.all([
            this.checkDatabaseHealth(),
            this.checkSensorsHealth(),
            this.checkAlertsHealth(),
            this.checkTelemetryHealth(),
            this.checkSystemHealth(),
        ]);

        const overallStatus = this.determineOverallStatus(databaseHealth, sensorsHealth, alertsHealth);

        return {
            status: overallStatus,
            timestamp: new Date(),
            database: databaseHealth,
            sensors: sensorsHealth,
            alerts: alertsHealth,
            telemetry: telemetryHealth,
            system: systemHealth,
        };
    }

    private async checkDatabaseHealth() {
        const startTime = Date.now();
        try {
            // Simple query to check DB responsiveness
            await this.sensorsRepository.query('SELECT 1');
            const responseTime = Date.now() - startTime;

            return {
                status: 'connected' as const,
                responseTime,
            };
        } catch (error) {
            return {
                status: 'disconnected' as const,
                responseTime: Date.now() - startTime,
            };
        }
    }

    private async checkSensorsHealth() {
        const total = await this.sensorsRepository.count();
        const active = await this.sensorsRepository.count({
            where: { status: 'active' },
        });

        // Find last active sensor, but handle potential null lastSeenAt
        let lastUpdate: Date | null = null;
        try {
            const lastActiveSensor = await this.sensorsRepository
                .createQueryBuilder('sensor')
                .where('sensor.status = :status', { status: 'active' })
                .orderBy('sensor.lastSeenAt', 'DESC', 'NULLS LAST')
                .getOne();

            lastUpdate = lastActiveSensor?.lastSeenAt || null;
        } catch (error) {
            // If query fails, just return null
            this.logger.warn('Failed to get last active sensor', error);
        }

        return {
            total,
            active,
            inactive: total - active,
            lastUpdate,
        };
    }

    private async checkAlertsHealth() {
        const now = new Date();
        const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

        const [last24h, lastHour, criticalOpen] = await Promise.all([
            this.alertsRepository.count({
                where: {
                    createdAt: MoreThanOrEqual(oneDayAgo),
                },
            }),
            this.alertsRepository.count({
                where: {
                    createdAt: MoreThanOrEqual(oneHourAgo),
                },
            }),
            this.alertsRepository.count({
                where: {
                    severity: 'critical',
                    currentState: In(['new', 'acknowledged', 'investigating']),
                },
            }),
        ]);

        return {
            last24h,
            lastHour,
            criticalOpen,
        };
    }

    private async checkTelemetryHealth() {
        const now = new Date();
        const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

        const [last24h, lastHour] = await Promise.all([
            this.telemetryRepository.count({
                where: {
                    eventTimestamp: MoreThanOrEqual(oneDayAgo),
                },
            }),
            this.telemetryRepository.count({
                where: {
                    eventTimestamp: MoreThanOrEqual(oneHourAgo),
                },
            }),
        ]);

        // Calculate processing rate (events per second over last hour)
        const processingRate = lastHour > 0 ? lastHour / 3600 : 0;

        return {
            last24h,
            lastHour,
            processingRate: Math.round(processingRate * 100) / 100,
        };
    }

    private checkSystemHealth() {
        const memoryUsage = process.memoryUsage();
        const totalMemory = memoryUsage.heapTotal;
        const usedMemory = memoryUsage.heapUsed;
        const percentage = (usedMemory / totalMemory) * 100;

        return {
            uptime: Math.floor(process.uptime()),
            memoryUsage: {
                used: Math.round(usedMemory / 1024 / 1024), // MB
                total: Math.round(totalMemory / 1024 / 1024), // MB
                percentage: Math.round(percentage * 100) / 100,
            },
            cpuUsage: 0, // TODO: Implement CPU usage tracking
        };
    }

    private determineOverallStatus(
        database: any,
        sensors: any,
        alerts: any,
    ): 'healthy' | 'degraded' | 'critical' {
        // Critical conditions
        if (database.status === 'disconnected') return 'critical';
        if (alerts.criticalOpen > 10) return 'critical';

        // Degraded conditions
        if (sensors.active === 0 && sensors.total > 0) return 'degraded';
        if (database.responseTime > 1000) return 'degraded';
        if (alerts.criticalOpen > 5) return 'degraded';

        return 'healthy';
    }

    async getHealthHistory(hours: number = 24): Promise<Array<{
        timestamp: Date;
        status: string;
        databaseResponseTime: number;
        activeSensors: number;
        alertsPerHour: number;
    }>> {
        // This would ideally store health snapshots in a separate table
        // For now, return mock data structure
        const history: Array<{
            timestamp: Date;
            status: string;
            databaseResponseTime: number;
            activeSensors: number;
            alertsPerHour: number;
        }> = [];
        const now = new Date();

        for (let i = hours; i >= 0; i--) {
            const timestamp = new Date(now.getTime() - i * 60 * 60 * 1000);
            history.push({
                timestamp,
                status: 'healthy',
                databaseResponseTime: 50 + Math.random() * 50,
                activeSensors: Math.floor(3 + Math.random() * 2),
                alertsPerHour: Math.floor(Math.random() * 20),
            });
        }

        return history;
    }
}
