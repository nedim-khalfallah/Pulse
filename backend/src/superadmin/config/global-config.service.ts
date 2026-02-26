import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GlobalConfig } from './entities/global-config.entity';

export interface ConfigData {
    detection: {
        sensitivity: string;
        autoBlock: boolean;
        blockDuration: number;
        minConfidence: number;
    };
    retention: {
        alertsDays: number;
        telemetryDays: number;
        logsDays: number;
    };
    system: {
        logLevel: string;
        maxBatchSize: number;
        apiRateLimit: number;
    };
    notifications: {
        emailEnabled: boolean;
        webhookEnabled: boolean;
        slackEnabled: boolean;
    };
}

const DEFAULT_CONFIG: ConfigData = {
    detection: {
        sensitivity: 'medium',
        autoBlock: true,
        blockDuration: 3600,
        minConfidence: 85,
    },
    retention: {
        alertsDays: 90,
        telemetryDays: 30,
        logsDays: 180,
    },
    system: {
        logLevel: 'info',
        maxBatchSize: 1000,
        apiRateLimit: 100,
    },
    notifications: {
        emailEnabled: true,
        webhookEnabled: false,
        slackEnabled: false,
    },
};

@Injectable()
export class GlobalConfigService {
    private readonly logger = new Logger(GlobalConfigService.name);

    constructor(
        @InjectRepository(GlobalConfig)
        private configRepository: Repository<GlobalConfig>,
    ) { }

    async getConfig(): Promise<ConfigData> {
        const config = await this.configRepository.findOne({
            where: { key: 'system_config' },
        });

        if (!config) {
            // Initialize with defaults
            return await this.initializeConfig();
        }

        return config.value as ConfigData;
    }

    async updateConfig(data: Partial<ConfigData>, userId?: number): Promise<ConfigData> {
        let config = await this.configRepository.findOne({
            where: { key: 'system_config' },
        });

        if (!config) {
            config = this.configRepository.create({
                key: 'system_config',
                value: DEFAULT_CONFIG,
                description: 'Global system configuration',
            });
        }

        // Merge with existing config
        const updatedValue = this.mergeConfig(config.value as ConfigData, data);

        // Validate config
        this.validateConfig(updatedValue);

        config.value = updatedValue;
        config.updatedBy = userId || null;

        await this.configRepository.save(config);

        this.logger.log(`Global configuration updated by user ${userId}`);

        return updatedValue;
    }

    async getDefaults(): Promise<ConfigData> {
        return DEFAULT_CONFIG;
    }

    async resetToDefaults(userId?: number): Promise<ConfigData> {
        return this.updateConfig(DEFAULT_CONFIG, userId);
    }

    private async initializeConfig(): Promise<ConfigData> {
        const config = this.configRepository.create({
            key: 'system_config',
            value: DEFAULT_CONFIG,
            description: 'Global system configuration',
        });

        await this.configRepository.save(config);
        this.logger.log('Global configuration initialized with defaults');

        return DEFAULT_CONFIG;
    }

    private mergeConfig(existing: ConfigData, updates: Partial<ConfigData>): ConfigData {
        return {
            detection: { ...existing.detection, ...(updates.detection || {}) },
            retention: { ...existing.retention, ...(updates.retention || {}) },
            system: { ...existing.system, ...(updates.system || {}) },
            notifications: { ...existing.notifications, ...(updates.notifications || {}) },
        };
    }

    private validateConfig(config: ConfigData): void {
        // Validation rules
        if (config.detection.minConfidence < 0 || config.detection.minConfidence > 100) {
            throw new Error('Min confidence must be between 0 and 100');
        }

        if (config.detection.blockDuration < 0) {
            throw new Error('Block duration must be positive');
        }

        if (config.retention.alertsDays < 1 || config.retention.alertsDays > 3650) {
            throw new Error('Alert retention must be between 1 and 3650 days');
        }

        if (config.retention.telemetryDays < 1 || config.retention.telemetryDays > 365) {
            throw new Error('Telemetry retention must be between 1 and 365 days');
        }

        if (config.retention.logsDays < 1 || config.retention.logsDays > 3650) {
            throw new Error('Logs retention must be between 1 and 3650 days');
        }

        if (config.system.maxBatchSize < 100 || config.system.maxBatchSize > 10000) {
            throw new Error('Max batch size must be between 100 and 10000');
        }

        if (config.system.apiRateLimit < 10 || config.system.apiRateLimit > 10000) {
            throw new Error('API rate limit must be between 10 and 10000');
        }

        const validSensitivity = ['low', 'medium', 'high'];
        if (!validSensitivity.includes(config.detection.sensitivity)) {
            throw new Error('Sensitivity must be low, medium, or high');
        }

        const validLogLevels = ['debug', 'info', 'warn', 'error'];
        if (!validLogLevels.includes(config.system.logLevel)) {
            throw new Error('Log level must be debug, info, warn, or error');
        }
    }
}
