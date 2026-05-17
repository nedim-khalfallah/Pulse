import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan, IsNull } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Sensor } from './entities/sensor.entity';

/**
 * Heartbeat monitoring service to detect offline sensors.
 * Runs periodic checks and updates sensor status.
 */
@Injectable()
export class HeartbeatMonitorService {
    private readonly logger = new Logger(HeartbeatMonitorService.name);

    // Configurable thresholds (in minutes)
    private readonly OFFLINE_THRESHOLD_MINUTES = 3;
    private readonly WARNING_THRESHOLD_MINUTES = 1;

    constructor(
        @InjectRepository(Sensor)
        private sensorsRepository: Repository<Sensor>,
    ) { }

    /**
     * Check for offline sensors every minute
     */
    @Cron(CronExpression.EVERY_MINUTE)
    async checkOfflineSensors() {
        this.logger.log('Running offline sensor check...');

        try {
            const now = new Date();
            const offlineThreshold = new Date(now.getTime() - (this.OFFLINE_THRESHOLD_MINUTES * 60 * 1000));
            const warningThreshold = new Date(now.getTime() - (this.WARNING_THRESHOLD_MINUTES * 60 * 1000));

            // Find sensors that haven't sent heartbeat recently or never did
            const staleSensors = await this.sensorsRepository.find({
                where: [
                    { lastHeartbeatAt: LessThan(offlineThreshold), status: 'active' },
                    { lastHeartbeatAt: LessThan(offlineThreshold), status: 'warning' },
                    { lastHeartbeatAt: IsNull(), status: 'active', createdAt: LessThan(offlineThreshold) },
                    { lastHeartbeatAt: IsNull(), status: 'warning', createdAt: LessThan(offlineThreshold) },
                ],
            });

            // Find sensors approaching offline status
            const warningSensors = await this.sensorsRepository.find({
                where: [
                    { lastHeartbeatAt: LessThan(warningThreshold), status: 'active' },
                ],
            });

            // Update offline sensors
            for (const sensor of staleSensors) {
                if (sensor.status !== 'inactive') {
                    this.logger.warn(
                        `Sensor ${sensor.id} (${sensor.hostname}) is offline. ` +
                        `Last heartbeat: ${sensor.lastHeartbeatAt}`
                    );

                    sensor.status = 'inactive';
                    await this.sensorsRepository.save(sensor);

                    // TODO: Generate alert for offline sensor
                    // await this.alertsService.createSystemAlert({
                    //     severity: 'high',
                    //     title: `Sensor Offline: ${sensor.hostname}`,
                    //     description: `Sensor ${sensor.id} has not sent heartbeat for ${this.OFFLINE_THRESHOLD_MINUTES} minutes`,
                    //     metadata: { sensorId: sensor.id, lastHeartbeat: sensor.lastHeartbeatAt }
                    // });
                }
            }

            // Update warning sensors
            for (const sensor of warningSensors) {
                if (sensor.status === 'active') {
                    const minsSinceHeartbeat = Math.floor(
                        (now.getTime() - new Date(sensor.lastHeartbeatAt).getTime()) / (60 * 1000)
                    );

                    if (minsSinceHeartbeat >= this.WARNING_THRESHOLD_MINUTES) {
                        this.logger.warn(
                            `Sensor ${sensor.id} (${sensor.hostname}) approaching offline. ` +
                            `Last heartbeat: ${minsSinceHeartbeat} mins ago`
                        );

                        sensor.status = 'warning';
                        await this.sensorsRepository.save(sensor);
                    }
                }
            }

            const offlineCount = staleSensors.length;
            const warningCount = warningSensors.filter(s =>
                (now.getTime() - new Date(s.lastHeartbeatAt).getTime()) / (60 * 1000) >= this.WARNING_THRESHOLD_MINUTES
            ).length;

            if (offlineCount > 0 || warningCount > 0) {
                this.logger.warn(`Offline check complete: ${offlineCount} offline, ${warningCount} warning`);
            } else {
                this.logger.log('Offline check complete: All sensors healthy');
            }

        } catch (error) {
            this.logger.error(`Error during offline sensor check: ${error.message}`);
        }
    }

    /**
     * Get sensor health statistics
     */
    async getSensorHealthStats() {
        const sensors = await this.sensorsRepository.find();
        const now = new Date();

        const stats = {
            total: sensors.length,
            online: 0,
            warning: 0,
            offline: 0,
            byStatus: {
                active: 0,
                inactive: 0,
                warning: 0,
                maintenance: 0,
                decommissioned: 0,
            }
        };

        for (const sensor of sensors) {
            // Count by status
            stats.byStatus[sensor.status] = (stats.byStatus[sensor.status] || 0) + 1;

            // Calculate health based on heartbeat
            if (sensor.lastHeartbeatAt) {
                const minutesSinceHeartbeat = Math.floor(
                    (now.getTime() - new Date(sensor.lastHeartbeatAt).getTime()) / (60 * 1000)
                );

                if (minutesSinceHeartbeat < this.WARNING_THRESHOLD_MINUTES) {
                    stats.online++;
                } else if (minutesSinceHeartbeat < this.OFFLINE_THRESHOLD_MINUTES) {
                    stats.warning++;
                } else {
                    stats.offline++;
                }
            } else {
                stats.offline++;
            }
        }

        return stats;
    }

    /**
     * Manually trigger offline sensor check (for testing)
     */
    async triggerOfflineCheck() {
        this.logger.log('Manual offline sensor check triggered');
        await this.checkOfflineSensors();
        return { status: 'completed' };
    }
}
