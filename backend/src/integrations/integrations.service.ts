import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Integration, IntegrationType, IntegrationStatus } from './entities/integration.entity';
import { IntegrationDelivery } from './entities/integration-delivery.entity';
import { CreateIntegrationDto, UpdateIntegrationDto, TestIntegrationDto } from './dto/integrations.dto';
import axios from 'axios';

@Injectable()
export class IntegrationsService {
    private readonly logger = new Logger(IntegrationsService.name);

    constructor(
        @InjectRepository(Integration)
        private integrationsRepository: Repository<Integration>,
        @InjectRepository(IntegrationDelivery)
        private deliveriesRepository: Repository<IntegrationDelivery>,
    ) { }

    async create(createIntegrationDto: CreateIntegrationDto, userId: number): Promise<Integration> {
        this.validateIntegrationConfig(createIntegrationDto.type, createIntegrationDto.config);

        const integration = this.integrationsRepository.create({
            ...createIntegrationDto,
            createdBy: userId,
        });

        return await this.integrationsRepository.save(integration);
    }

    async findAll(): Promise<Integration[]> {
        return await this.integrationsRepository.find({
            order: { createdAt: 'DESC' },
        });
    }

    async findOne(id: number): Promise<Integration> {
        const integration = await this.integrationsRepository.findOne({
            where: { id },
        });

        if (!integration) {
            throw new NotFoundException(`Integration with ID ${id} not found`);
        }

        return integration;
    }

    async update(id: number, updateIntegrationDto: UpdateIntegrationDto): Promise<Integration> {
        const integration = await this.findOne(id);

        if (updateIntegrationDto.config) {
            this.validateIntegrationConfig(integration.type, updateIntegrationDto.config);
        }

        Object.assign(integration, updateIntegrationDto);
        return await this.integrationsRepository.save(integration);
    }

    async remove(id: number): Promise<void> {
        const integration = await this.findOne(id);
        await this.integrationsRepository.remove(integration);
    }

    async testIntegration(id: number, testDto: TestIntegrationDto = {}): Promise<{ success: boolean; message: string; details?: any }> {
        const integration = await this.findOne(id);

        const testPayload = testDto.testPayload || {
            title: 'Test Alert from VetraGuard',
            severity: 'high',
            description: 'This is a test notification from your integration.',
            timestamp: new Date().toISOString(),
        };

        try {
            const startTime = Date.now();
            const result = await this.deliverNotification(integration, 'test_event', testPayload, null);
            const duration = Date.now() - startTime;

            return {
                success: result.success,
                message: result.success ? 'Test notification sent successfully' : 'Test notification failed',
                details: {
                    statusCode: result.statusCode,
                    responseBody: result.responseBody,
                    errorMessage: result.errorMessage,
                    duration: `${duration}ms`,
                },
            };
        } catch (error) {
            this.logger.error(`Test integration failed for ${integration.name}:`, error);
            return {
                success: false,
                message: 'Test notification failed',
                details: { error: error.message },
            };
        }
    }

    async deliverNotification(
        integration: Integration,
        eventType: string,
        payload: Record<string, any>,
        alertId: number | null,
    ): Promise<{
        success: boolean;
        statusCode?: number;
        responseBody?: string;
        errorMessage?: string;
    }> {
        const startTime = Date.now();
        let success = false;
        let statusCode: number | null = null;
        let responseBody: string | null = null;
        let errorMessage: string | null = null;

        try {
            switch (integration.type) {
                case IntegrationType.WEBHOOK:
                    const webhookResult = await this.deliverWebhook(integration, payload);
                    success = webhookResult.success;
                    statusCode = webhookResult.statusCode;
                    responseBody = webhookResult.responseBody;
                    errorMessage = webhookResult.errorMessage ?? null;
                    break;

                case IntegrationType.SLACK:
                    const slackResult = await this.deliverSlack(integration, payload);
                    success = slackResult.success;
                    statusCode = slackResult.statusCode;
                    responseBody = slackResult.responseBody;
                    errorMessage = slackResult.errorMessage ?? null;
                    break;

                case IntegrationType.MICROSOFT_TEAMS:
                    const teamsResult = await this.deliverTeams(integration, payload);
                    success = teamsResult.success;
                    statusCode = teamsResult.statusCode;
                    responseBody = teamsResult.responseBody;
                    errorMessage = teamsResult.errorMessage ?? null;
                    break;

                case IntegrationType.PAGERDUTY:
                    const pagerdutyResult = await this.deliverPagerDuty(integration, payload);
                    success = pagerdutyResult.success;
                    statusCode = pagerdutyResult.statusCode;
                    responseBody = pagerdutyResult.responseBody;
                    errorMessage = pagerdutyResult.errorMessage ?? null;
                    break;

                default:
                    throw new Error(`Unsupported integration type: ${integration.type}`);
            }

            // Update integration stats
            await this.updateIntegrationStats(integration.id, success, errorMessage);

        } catch (error) {
            this.logger.error(`Delivery failed for integration ${integration.name}:`, error);
            success = false;
            errorMessage = error.message;
            await this.updateIntegrationStats(integration.id, false, error.message);
        }

        // Log delivery
        const duration = Date.now() - startTime;
        await this.logDelivery(
            integration.id,
            alertId,
            eventType,
            payload,
            success,
            statusCode,
            responseBody,
            errorMessage,
            duration,
        );

        return {
            success,
            statusCode: statusCode ?? undefined,
            responseBody: responseBody ?? undefined,
            errorMessage: errorMessage ?? undefined
        };

    }

    private async deliverWebhook(integration: Integration, payload: Record<string, any>): Promise<{
        success: boolean;
        statusCode: number;
        responseBody: string;
        errorMessage?: string;
    }> {
        const { url, headers = {}, method = 'POST' } = integration.config;

        if (!url) {
            throw new BadRequestException('Webhook URL is required');
        }

        try {
            const response = await axios({
                method,
                url,
                data: payload,
                headers: {
                    'Content-Type': 'application/json',
                    ...headers,
                },
                timeout: 10000,
            });

            return {
                success: response.status >= 200 && response.status < 300,
                statusCode: response.status,
                responseBody: typeof response.data === 'string' ? response.data : JSON.stringify(response.data),
            };
        } catch (error) {
            return {
                success: false,
                statusCode: error.response?.status || 0,
                responseBody: error.response?.data ? JSON.stringify(error.response.data) : '',
                errorMessage: error.message,
            };
        }
    }

    private async deliverSlack(integration: Integration, payload: Record<string, any>): Promise<{
        success: boolean;
        statusCode: number;
        responseBody: string;
        errorMessage?: string;
    }> {
        const { webhookUrl } = integration.config;

        if (!webhookUrl) {
            throw new BadRequestException('Slack webhook URL is required');
        }

        const slackMessage = {
            text: payload.title || 'VetraGuard Alert',
            blocks: [
                {
                    type: 'header',
                    text: {
                        type: 'plain_text',
                        text: payload.title || 'VetraGuard Alert',
                    },
                },
                {
                    type: 'section',
                    fields: [
                        {
                            type: 'mrkdwn',
                            text: `*Severity:*\n${payload.severity || 'N/A'}`,
                        },
                        {
                            type: 'mrkdwn',
                            text: `*Time:*\n${payload.timestamp || new Date().toISOString()}`,
                        },
                    ],
                },
                {
                    type: 'section',
                    text: {
                        type: 'mrkdwn',
                        text: payload.description || 'No description provided',
                    },
                },
            ],
        };

        try {
            const response = await axios.post(webhookUrl, slackMessage, {
                headers: { 'Content-Type': 'application/json' },
                timeout: 10000,
            });

            return {
                success: response.status === 200,
                statusCode: response.status,
                responseBody: response.data,
            };
        } catch (error) {
            return {
                success: false,
                statusCode: error.response?.status || 0,
                responseBody: error.response?.data || '',
                errorMessage: error.message,
            };
        }
    }

    private async deliverTeams(integration: Integration, payload: Record<string, any>): Promise<{
        success: boolean;
        statusCode: number;
        responseBody: string;
        errorMessage?: string;
    }> {
        const { webhookUrl } = integration.config;

        if (!webhookUrl) {
            throw new BadRequestException('Teams webhook URL is required');
        }

        const teamsMessage = {
            '@type': 'MessageCard',
            '@context': 'http://schema.org/extensions',
            themeColor: payload.severity === 'critical' ? 'FF0000' : payload.severity === 'high' ? 'FFA500' : '0078D7',
            summary: payload.title || 'VetraGuard Alert',
            sections: [
                {
                    activityTitle: payload.title || 'VetraGuard Alert',
                    activitySubtitle: payload.timestamp || new Date().toISOString(),
                    facts: [
                        {
                            name: 'Severity',
                            value: payload.severity || 'N/A',
                        },
                        {
                            name: 'Description',
                            value: payload.description || 'No description provided',
                        },
                    ],
                    markdown: true,
                },
            ],
        };

        try {
            const response = await axios.post(webhookUrl, teamsMessage, {
                headers: { 'Content-Type': 'application/json' },
                timeout: 10000,
            });

            return {
                success: response.status === 200,
                statusCode: response.status,
                responseBody: response.data,
            };
        } catch (error) {
            return {
                success: false,
                statusCode: error.response?.status || 0,
                responseBody: error.response?.data || '',
                errorMessage: error.message,
            };
        }
    }

    private async deliverPagerDuty(integration: Integration, payload: Record<string, any>): Promise<{
        success: boolean;
        statusCode: number;
        responseBody: string;
        errorMessage?: string;
    }> {
        const { integrationKey } = integration.config;

        if (!integrationKey) {
            throw new BadRequestException('PagerDuty integration key is required');
        }

        const pagerdutyEvent = {
            routing_key: integrationKey,
            event_action: 'trigger',
            payload: {
                summary: payload.title || 'VetraGuard Alert',
                severity: payload.severity || 'warning',
                source: 'VetraGuard',
                timestamp: payload.timestamp || new Date().toISOString(),
                custom_details: payload,
            },
        };

        try {
            const response = await axios.post('https://events.pagerduty.com/v2/enqueue', pagerdutyEvent, {
                headers: { 'Content-Type': 'application/json' },
                timeout: 10000,
            });

            return {
                success: response.status === 202,
                statusCode: response.status,
                responseBody: JSON.stringify(response.data),
            };
        } catch (error) {
            return {
                success: false,
                statusCode: error.response?.status || 0,
                responseBody: error.response?.data ? JSON.stringify(error.response.data) : '',
                errorMessage: error.message,
            };
        }
    }

    private async updateIntegrationStats(integrationId: number, success: boolean, errorMessage: string | null): Promise<void> {
        const integration = await this.findOne(integrationId);

        integration.lastTriggeredAt = new Date();

        if (success) {
            integration.successCount += 1;
            integration.lastSuccessAt = new Date();
            integration.status = IntegrationStatus.ACTIVE;
            integration.lastErrorMessage = null;
        } else {
            integration.failureCount += 1;
            integration.lastErrorAt = new Date();
            integration.lastErrorMessage = errorMessage;
            integration.status = IntegrationStatus.ERROR;
        }

        await this.integrationsRepository.save(integration);
    }

    private async logDelivery(
        integrationId: number,
        alertId: number | null,
        eventType: string,
        payload: Record<string, any>,
        success: boolean,
        statusCode: number | null,
        responseBody: string | null,
        errorMessage: string | null,
        durationMs: number,
    ): Promise<void> {
        const delivery = this.deliveriesRepository.create({
            integrationId,
            alertId,
            eventType,
            payload,
            success,
            statusCode,
            responseBody,
            errorMessage,
            responseDurationMs: durationMs,
        });

        await this.deliveriesRepository.save(delivery);
    }

    async getDeliveryHistory(integrationId: number, limit: number = 50): Promise<IntegrationDelivery[]> {
        return await this.deliveriesRepository.find({
            where: { integrationId },
            order: { deliveredAt: 'DESC' },
            take: limit,
        });
    }

    private validateIntegrationConfig(type: IntegrationType, config: Record<string, any>): void {
        switch (type) {
            case IntegrationType.WEBHOOK:
                if (!config.url) {
                    throw new BadRequestException('Webhook URL is required');
                }
                break;
            case IntegrationType.SLACK:
                if (!config.webhookUrl) {
                    throw new BadRequestException('Slack webhook URL is required');
                }
                break;
            case IntegrationType.MICROSOFT_TEAMS:
                if (!config.webhookUrl) {
                    throw new BadRequestException('Teams webhook URL is required');
                }
                break;
            case IntegrationType.PAGERDUTY:
                if (!config.integrationKey) {
                    throw new BadRequestException('PagerDuty integration key is required');
                }
                break;
        }
    }
}
