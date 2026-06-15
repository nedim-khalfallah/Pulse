import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Sensor } from '../sensors/entities/sensor.entity';
import { AgentVersionConfig } from './entities/agent-version-config.entity';
import { AgentsService } from './agents.service';

/**
 * Periodically checks for sensors with a pending OTA update that has not been
 * acknowledged (i.e. agentVersion hasn't changed since the push). If more than
 * 2 hours have passed, it re-publishes the MQTT update command.
 *
 * After 3 failed attempts the sensor is marked as updateFailed so the dashboard
 * can surface it to the admin.
 */
@Injectable()
export class AgentsUpdateRetryService {
    private readonly logger = new Logger(AgentsUpdateRetryService.name);
    private readonly MAX_RETRIES   = 3;
    private readonly RETRY_AFTER_MS = 2 * 60 * 60 * 1000; // 2 hours

    constructor(
        @InjectRepository(Sensor)
        private readonly sensorRepo: Repository<Sensor>,
        @InjectRepository(AgentVersionConfig)
        private readonly versionRepo: Repository<AgentVersionConfig>,
        private readonly agentsService: AgentsService,
    ) {}

    /**
     * Runs every 30 minutes. Finds stale pending-update sensors and retries
     * the MQTT push if the retry window has elapsed.
     */
    @Cron('*/30 * * * *')
    async retryPendingUpdates(): Promise<void> {
        this.logger.debug('Running pending-update retry check...');

        const config = await this.versionRepo.findOne({ where: { id: 'current' } });
        if (!config) return;

        // Find all sensors that have a pendingUpdate flag set
        const sensors = await this.sensorRepo
            .createQueryBuilder('sensor')
            .where("sensor.settings->>'pendingUpdate' = 'true'")
            .andWhere("sensor.settings->>'updateFailed' != 'true'")
            .andWhere('sensor.deleted_at IS NULL')
            .getMany();

        if (sensors.length === 0) {
            this.logger.debug('No sensors with pending updates found.');
            return;
        }

        const now = Date.now();

        for (const sensor of sensors) {
            const settings = sensor['settings'] || {};
            const pushedAt    = settings['updatePushedAt']   ? new Date(settings['updatePushedAt']).getTime() : 0;
            const retryCount  = settings['updateRetryCount'] ?? 0;
            const agentVersion = sensor.agentVersion;

            // If the agent has already updated (version changed), clear the flag
            if (agentVersion && agentVersion === config.latestVersion) {
                this.logger.log(`Sensor ${sensor.id}: update completed (version matches latest). Clearing pendingUpdate.`);
                sensor['settings']['pendingUpdate']  = false;
                sensor['settings']['updateFailed']   = false;
                await this.sensorRepo.save(sensor);
                continue;
            }

            // Check if enough time has passed to retry
            if (now - pushedAt < this.RETRY_AFTER_MS) {
                this.logger.debug(`Sensor ${sensor.id}: last push was ${Math.floor((now - pushedAt) / 60000)} min ago — too soon to retry.`);
                continue;
            }

            // Max retries reached — mark as failed
            if (retryCount >= this.MAX_RETRIES) {
                this.logger.warn(`Sensor ${sensor.id}: update retry limit (${this.MAX_RETRIES}) reached. Marking as updateFailed.`);
                sensor['settings']['updateFailed'] = true;
                sensor['settings']['pendingUpdate'] = false;
                await this.sensorRepo.save(sensor);
                continue;
            }

            // Re-push the MQTT update command via the existing triggerUpdate logic
            try {
                this.logger.log(`Sensor ${sensor.id}: retry #${retryCount + 1} — re-publishing MQTT update command.`);
                await this.agentsService.triggerUpdate(Number(sensor.id));
                // Update the retry metadata after re-trigger (triggerUpdate resets pushedAt)
                sensor['settings']['updateRetryCount'] = retryCount + 1;
                await this.sensorRepo.save(sensor);
            } catch (err) {
                this.logger.error(`Sensor ${sensor.id}: retry failed — ${err.message}`);
            }
        }
    }
}
