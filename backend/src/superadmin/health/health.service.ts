import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThanOrEqual, In } from 'typeorm';
import { Sensor } from '../../sensors/entities/sensor.entity';
import { TelemetryEvent } from '../../telemetry/entities/telemetry.entity';
import { Alert } from '../../alerts/entities/alert.entity';
import { MlService } from '../../ml/ml.service';
import * as net from 'net';

export interface HealthMetrics {
    status: 'healthy' | 'degraded' | 'critical';
    timestamp: Date;
    uptime?: {
        seconds: number;
        formatted: string;
    };
    services?: {
        api: {
            status: string;
            version: string;
        };
        database: {
            status: string;
            latency: string;
            type: string;
        };
        mqtt: {
            status: string;
            connected: boolean;
        };
        detection: {
            status: string;
            signatures: number;
        };
    };
    metrics?: {
        sensors: {
            total: number;
            active: number;
            offline: number;
        };
        alerts: {
            total: number;
            critical: number;
        };
    };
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
        platform?: string;
        nodeVersion?: string;
        memory?: {
            used: string;
            total: string;
        };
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
        private mlService: MlService,
    ) { }

    private formatUptime(seconds: number): string {
        const d = Math.floor(seconds / (3600 * 24));
        const h = Math.floor((seconds % (3600 * 24)) / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);

        const parts: string[] = [];
        if (d > 0) parts.push(`${d}d`);
        if (h > 0) parts.push(`${h}h`);
        if (m > 0) parts.push(`${m}m`);
        parts.push(`${s}s`);
        return parts.join(' ');
    }

    private checkMqttHealth(): Promise<{ status: 'connected' | 'disconnected'; connected: boolean }> {
        return new Promise((resolve) => {
            const host = process.env.MQTT_HOST || 'pulse-broker';
            const port = parseInt(process.env.MQTT_PORT || '1883', 10);
            
            const socket = new net.Socket();
            socket.setTimeout(2000);
            
            socket.on('connect', () => {
                socket.destroy();
                resolve({ status: 'connected', connected: true });
            });
            
            socket.on('error', () => {
                socket.destroy();
                resolve({ status: 'disconnected', connected: false });
            });
            
            socket.on('timeout', () => {
                socket.destroy();
                resolve({ status: 'disconnected', connected: false });
            });
            
            socket.connect(port, host);
        });
    }

    async getHealthMetrics(): Promise<HealthMetrics> {
        const [
            databaseHealth,
            sensorsHealth,
            alertsHealth,
            telemetryHealth,
            systemHealth,
            mqttHealth,
        ] = await Promise.all([
            this.checkDatabaseHealth(),
            this.checkSensorsHealth(),
            this.checkAlertsHealth(),
            this.checkTelemetryHealth(),
            this.checkSystemHealth(),
            this.checkMqttHealth(),
        ]);

        const overallStatus = this.determineOverallStatus(databaseHealth, sensorsHealth, alertsHealth);

        // Fetch signatures count
        let signaturesCount = 0;
        try {
            const signaturesCountResult = await this.sensorsRepository.query('SELECT COUNT(*) as count FROM detection_signatures');
            signaturesCount = parseInt(signaturesCountResult[0]?.count ?? '0', 10);
        } catch (error) {
            this.logger.warn(`Failed to fetch signature count: ${error.message}`);
        }

        // Verify ML status from MlService
        let detectionStatus = 'offline';
        try {
            const models = this.mlService.getModelStatus();
            const anyLoaded = models.some(m => m.loaded);
            detectionStatus = anyLoaded ? 'healthy' : 'degraded';
        } catch (error) {
            this.logger.warn(`Failed to check ML status: ${error.message}`);
        }

        const uptimeSeconds = Math.floor(process.uptime());

        return {
            status: overallStatus,
            timestamp: new Date(),
            uptime: {
                seconds: uptimeSeconds,
                formatted: this.formatUptime(uptimeSeconds),
            },
            services: {
                api: {
                    status: 'running',
                    version: process.env.npm_package_version || '1.0.0',
                },
                database: {
                    status: databaseHealth.status === 'connected' ? 'connected' : 'disconnected',
                    latency: `${databaseHealth.responseTime}ms`,
                    type: 'PostgreSQL',
                },
                mqtt: {
                    status: mqttHealth.status,
                    connected: mqttHealth.connected,
                },
                detection: {
                    status: detectionStatus,
                    signatures: signaturesCount,
                },
            },
            metrics: {
                sensors: {
                    total: sensorsHealth.total,
                    active: sensorsHealth.active,
                    offline: sensorsHealth.inactive,
                },
                alerts: {
                    total: alertsHealth.last24h,
                    critical: alertsHealth.criticalOpen,
                },
            },
            database: databaseHealth,
            sensors: sensorsHealth,
            alerts: alertsHealth,
            telemetry: telemetryHealth,
            system: {
                ...systemHealth,
                platform: process.platform,
                nodeVersion: process.version,
                memory: {
                    used: `${Math.round(process.memoryUsage().heapUsed / 1024 / 1024)}MB`,
                    total: `${Math.round(process.memoryUsage().heapTotal / 1024 / 1024)}MB`,
                },
            },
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
