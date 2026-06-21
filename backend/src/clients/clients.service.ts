import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, ILike, DataSource } from 'typeorm';
import { Client } from './entities/client.entity';
import { CreateClientDto } from './dto/create-client.dto';
import { EmailService } from '../email/email.service';
import { ConfigService } from '@nestjs/config';
import { AgentFleetService } from '../agents/agent-fleet.service';
import * as crypto from 'crypto';

@Injectable()
export class ClientsService {
    constructor(
        @InjectRepository(Client)
        private clientsRepository: Repository<Client>,
        private emailService: EmailService,
        private configService: ConfigService,
        private dataSource: DataSource,
        private agentFleetService: AgentFleetService,
    ) { }

    async findAll(): Promise<Client[]> {
        return this.clientsRepository.find({
            where: { isActive: true, deletedAt: IsNull() },
            order: { name: 'ASC' },
        });
    }

    // For super admin - sees everything, with optional filters
    async findAllAdmin(filters?: { isActive?: string; plan?: string; search?: string }): Promise<Client[]> {
        const where: any = { deletedAt: IsNull() };

        if (filters?.isActive !== undefined && filters.isActive !== '') {
            where.isActive = filters.isActive === 'true';
        }
        if (filters?.plan) {
            where.subscriptionPlan = filters.plan;
        }
        if (filters?.search) {
            where.name = ILike(`%${filters.search}%`);
        }

        return this.clientsRepository.find({
            order: { name: 'ASC' },
            where,
            relations: ['users', 'sensors', 'pricingPlan'],
        });
    }

    async softDelete(id: number): Promise<void> {
        const client = await this.findOne(id);
        await this.clientsRepository.softDelete(client.id);
    }

    async activate(id: number): Promise<Client> {
        await this.clientsRepository.update(id, {
            isActive: true,
            subscriptionStatus: 'active',
            suspendedAt: null,
            cancelledAt: null,
            gracePeriodEndsAt: null,
            suspensionReason: null,
            dashboardReadOnly: false,
        });

        const client = await this.findOne(id);

        // CASCADE: set all client's sensors back to 'active'
        await this.dataSource.query(
            `UPDATE sensors SET status = 'active', suspended_at = NULL, suspension_reason = NULL WHERE client_id = $1 AND deleted_at IS NULL`,
            [id.toString()]
        );

        // CASCADE: call agentFleetService.resumeClient(clientId)
        await this.agentFleetService.resumeClient(id.toString());

        // Send activation email
        if (client.contactEmail) {
            await this.emailService.sendSubscriptionReactivated(client.contactEmail, client.name);
        }

        return client;
    }

    async deactivate(id: number, reason?: 'cancelled' | 'payment_failed' | 'manual'): Promise<Client> {
        const subStatus = reason === 'cancelled' ? 'cancelled' : 'suspended';
        const suspensionReason = reason || 'manual';

        await this.clientsRepository.update(id, {
            isActive: false,
            subscriptionStatus: subStatus,
            suspendedAt: subStatus === 'suspended' ? new Date() : undefined,
            cancelledAt: subStatus === 'cancelled' ? new Date() : undefined,
            suspensionReason,
        });

        const client = await this.findOne(id);

        // CASCADE: set all client's sensors status = 'suspended' (or decommissioned if cancelled)
        const sensorStatus = subStatus === 'cancelled' ? 'decommissioned' : 'suspended';
        await this.dataSource.query(
            `UPDATE sensors SET status = $1, suspended_at = NOW(), suspension_reason = $2 WHERE client_id = $3 AND deleted_at IS NULL`,
            [sensorStatus, suspensionReason, id.toString()]
        );

        // CASCADE: broadcast suspend command to all active agents via MQTT
        await this.agentFleetService.suspendClient(id.toString(), suspensionReason);

        // CASCADE: revoke all provision tokens for this client
        await this.dataSource.query(
            `UPDATE provision_tokens SET revoked = true WHERE client_id = $1 AND used_at IS NULL`,
            [id.toString()]
        );

        // Send suspension email to client contact
        if (client.contactEmail) {
            await this.emailService.sendSubscriptionSuspended(client.contactEmail, client.name, suspensionReason);
        }

        return client;
    }

    async findOne(id: number): Promise<Client> {
        const client = await this.clientsRepository.findOne({
            where: { id: id.toString(), deletedAt: IsNull() },
            relations: ['users', 'sensors', 'pricingPlan'],
        });
        if (!client) {
            throw new NotFoundException(`Client with ID ${id} not found`);
        }
        return client;
    }

    async getResolvedFeatures(clientId: number) {
        const client = await this.clientsRepository.findOne({
            where: { id: clientId.toString(), deletedAt: IsNull() },
            relations: ['pricingPlan'],
        });
        if (!client) {
            throw new NotFoundException(`Client with ID ${clientId} not found`);
        }

        const defaults = {
            mlEnabled: false,
            ruleEnabled: true,
            logVisibilityPeriodDays: 30,
            coldStorageEnabled: false,
            mlLatestAccess: false,
            maxAgentVersion: 'latest',
            maxSensors: 10,
            maxUsers: 5,
        };

        const overrides = client.customPlanOverrides || {};
        const plan = (client.pricingPlan || {}) as any;

        return {
            mlEnabled: overrides.mlEnabled ?? plan.ml ?? defaults.mlEnabled,
            ruleEnabled: overrides.ruleEnabled ?? plan.rules ?? defaults.ruleEnabled,
            logVisibilityPeriodDays: overrides.logVisibilityPeriodDays ?? plan.logVisibilityPeriodDays ?? defaults.logVisibilityPeriodDays,
            coldStorageEnabled: overrides.coldStorageEnabled ?? plan.coldStorageEnabled ?? defaults.coldStorageEnabled,
            mlLatestAccess: overrides.mlLatestAccess ?? plan.mlLatestAccess ?? defaults.mlLatestAccess,
            maxAgentVersion: overrides.maxAgentVersion ?? plan.maxAgentVersion ?? defaults.maxAgentVersion,
            maxSensors: overrides.maxSensors ?? client.maxSensors ?? plan.sensors ?? defaults.maxSensors,
            maxUsers: overrides.maxUsers ?? client.maxUsers ?? plan.users ?? defaults.maxUsers,
        };
    }

    async findBySlug(slug: string): Promise<Client | null> {
        return this.clientsRepository.findOne({
            where: { slug, deletedAt: IsNull() },
        });
    }

    async findByApiKey(apiKey: string): Promise<Client | null> {
        return this.clientsRepository.findOne({
            where: { apiKey, isActive: true, deletedAt: IsNull() },
        });
    }

    async validateApiKey(clientSlug: string, apiKey: string): Promise<{ valid: boolean; client?: Client; error?: string }> {
        const client = await this.findBySlug(clientSlug);

        if (!client) {
            return { valid: false, error: 'Client ID not found' };
        }

        if (!client.apiKey) {
            return { valid: false, error: 'Client has no API key configured' };
        }

        if (client.apiKey !== apiKey) {
            return { valid: false, error: 'Invalid API key' };
        }

        if (!client.isActive) {
            return { valid: false, error: 'Client is not active' };
        }

        return { valid: true, client };
    }

    async create(createClientDto: CreateClientDto): Promise<Client> {
        const payload: any = {
            ...createClientDto,
            pricingPlanId: createClientDto.pricingPlanId ? String(createClientDto.pricingPlanId) : undefined,
        };

        if (payload.pricingPlanId) {
            try {
                const plans = await this.dataSource.query(
                    `SELECT users, sensors FROM pricing_plans WHERE id = $1`,
                    [parseInt(payload.pricingPlanId)]
                );
                if (plans && plans.length > 0) {
                    payload.maxUsers = plans[0].users;
                    payload.maxSensors = plans[0].sensors;
                }
            } catch (err) {
                console.error('Failed to query pricing plan for base limits:', err);
            }
        }

        const client = this.clientsRepository.create(payload as any);
        return this.clientsRepository.save(client as unknown as Client);
    }

    async update(id: number, updateData: any): Promise<Client> {
        const payload: any = {
            ...updateData,
            pricingPlanId: updateData.pricingPlanId ? String(updateData.pricingPlanId) : undefined,
        };

        if (payload.pricingPlanId) {
            try {
                const plans = await this.dataSource.query(
                    `SELECT users, sensors FROM pricing_plans WHERE id = $1`,
                    [parseInt(payload.pricingPlanId)]
                );
                if (plans && plans.length > 0) {
                    payload.maxUsers = plans[0].users;
                    payload.maxSensors = plans[0].sensors;
                }
            } catch (err) {
                console.error('Failed to query pricing plan for base limits:', err);
            }
        }

        await this.clientsRepository.update(id, payload as any);
        const updated = await this.findOne(id);
        if (!updated) {
            throw new NotFoundException(`Client with ID ${id} not found`);
        }
        return updated;
    }

    async getDefaultClient(): Promise<Client> {
        const client = await this.findBySlug('primary');
        if (!client) {
            // Fallback to first available if primary missing
            const first = await this.clientsRepository.findOne({ where: { deletedAt: IsNull() } });
            if (first) return first;

            throw new Error('Default client not found. Run database migrations.');
        }
        return client;
    }

    /**
     * Generate API key for client (if they don't have one)
     */
    async generateApiKey(id: number): Promise<{ apiKey: string }> {
        const client = await this.findOne(id);

        if (client.apiKey) {
            throw new BadRequestException('Client already has an API key. Use regenerate instead.');
        }

        const apiKey = this._generateSecureApiKey(client.slug);
        await this.clientsRepository.update(id, { apiKey });

        return { apiKey };
    }

    /**
     * Regenerate API key for client (replaces existing key)
     */
    async regenerateApiKey(id: number): Promise<{ apiKey: string; warning: string }> {
        const client = await this.findOne(id);

        const apiKey = this._generateSecureApiKey(client.slug);
        await this.clientsRepository.update(id, { apiKey });

        return {
            apiKey,
            warning: 'Previous API key has been revoked. Update all sensors with new key.'
        };
    }

    /**
     * Send sensor installation credentials email
     */
    async sendCredentials(id: number, recipientEmail: string): Promise<{ success: boolean; error?: string }> {
        const client = await this.findOne(id);

        if (!client.apiKey) {
            throw new BadRequestException(
                'Client has no API key. Generate one first using the Generate API Key option.'
            );
        }

        // Legacy sendCredentials — builds a placeholder download URL.
        // Replace with DownloadService.generateSetupDownloadUrl() once
        // the full Pulse provisioning flow is wired into ClientsService.
        const backendUrl = this.configService.get<string>('API_BASE_URL', 'http://localhost:3001');
        const placeholderUrl = `${backendUrl}/download/pulse-setup?token=<generate-provision-token>`;

        return this.emailService.sendInstallerPackage(
            recipientEmail,
            client.name,
            placeholderUrl,
        );
    }

    /**
     * Extend client's subscription expiresAt and reactivate if suspended/grace_period
     */
    async extendSubscription(id: number, expiresAt: Date): Promise<Client> {
        const client = await this.findOne(id);
        const wasInactive = !client.isActive || client.subscriptionStatus === 'suspended' || client.subscriptionStatus === 'grace_period';

        await this.clientsRepository.update(id, {
            expiresAt,
            isActive: true,
            subscriptionStatus: 'active',
            gracePeriodEndsAt: null,
            suspendedAt: null,
            cancelledAt: null,
            dashboardReadOnly: false,
            suspensionReason: null,
        });

        const updatedClient = await this.findOne(id);

        if (wasInactive) {
            // CASCADE: set all client's sensors back to 'active'
            await this.dataSource.query(
                `UPDATE sensors SET status = 'active', suspended_at = NULL, suspension_reason = NULL WHERE client_id = $1 AND deleted_at IS NULL`,
                [id.toString()]
            );

            // CASCADE: call agentFleetService.resumeClient(clientId)
            await this.agentFleetService.resumeClient(id.toString());
        }

        return updatedClient;
    }

    /**
     * Move client into grace_period status
     */
    async enterGracePeriod(id: number, reason: string): Promise<Client> {
        const graceEnds = new Date();
        graceEnds.setDate(graceEnds.getDate() + 7); // 7 days grace

        await this.clientsRepository.update(id, {
            subscriptionStatus: 'grace_period',
            gracePeriodEndsAt: graceEnds,
            suspensionReason: reason,
        });

        const client = await this.findOne(id);

        // Broadcast grace period warning to client's sensors
        await this.agentFleetService.broadcastToClient(String(id), {
            command: 'grace_period',
            days_remaining: 7,
        });

        // Send payment failed email
        if (client.contactEmail) {
            await this.emailService.sendExpiryReminder(client.contactEmail, client.name, 0); // Day 0 reminder
        }

        return client;
    }

    /**
     * Update client settings (e.g. expected countries)
     */
    async updateSettings(id: number, body: { expectedCountries?: string[] }): Promise<Client> {
        const client = await this.clientsRepository.findOne({ where: { id: id.toString() } });
        if (!client) {
            throw new NotFoundException(`Client with ID ${id} not found`);
        }
        const settings = client.settings || {};
        if (body.expectedCountries) {
            settings.expected_countries = body.expectedCountries;
        }
        client.settings = settings;
        return this.clientsRepository.save(client);
    }

    /**
     * Generate a cryptographically secure API key
     */
    private _generateSecureApiKey(clientSlug: string): string {
        // Generate 32 random bytes (256 bits)
        const randomBytes = crypto.randomBytes(32).toString('hex');

        // Format: {slug}_sk_{random}
        // 'sk' prefix indicates "sensor key"
        return `${clientSlug}_sk_${randomBytes}`;
    }
}
