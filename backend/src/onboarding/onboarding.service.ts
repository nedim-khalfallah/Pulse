import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Client } from '../clients/entities/client.entity';
import { ClientsService } from '../clients/clients.service';
import { AgentsService } from '../agents/agents.service';
import { DownloadService } from '../download/download.service';
import { EmailService } from '../email/email.service';
import { OnboardClientDto } from './dto/onboard-client.dto';
import * as crypto from 'crypto';

@Injectable()
export class OnboardingService {
    private readonly logger = new Logger(OnboardingService.name);

    constructor(
        @InjectRepository(Client)
        private readonly clientRepo: Repository<Client>,
        private readonly clientsService: ClientsService,
        private readonly agentsService: AgentsService,
        private readonly downloadService: DownloadService,
        private readonly emailService: EmailService,
    ) {}

    /**
     * Handles automated or manual client onboarding:
     * 1. Generates a collision-resistant unique slug
     * 2. Creates the client database record
     * 3. Generates the organization API key
     * 4. Generates a secure, short-lived provision token
     * 5. Creates a signed installer package download URL
     * 6. Dispatches the premium welcome email
     */
    async onboardNewClient(dto: OnboardClientDto): Promise<{
        client: Client;
        apiKey: string;
        token: string;
        downloadUrl: string;
    }> {
        // 1. Generate slug & handle collisions
        let slug = this.generateSlug(dto.name);
        const existing = await this.clientsService.findBySlug(slug);
        if (existing) {
            const suffix = crypto.randomBytes(2).toString('hex');
            slug = `${slug}-${suffix}`;
        }

        // 2. Create client record
        const client = await this.clientsService.create({
            name: dto.name,
            slug,
            contactEmail: dto.contactEmail,
            pricingPlanId: dto.pricingPlanId,
            subscriptionPlan: dto.subscriptionPlan || 'basic',
            maxSensors: dto.maxSensors,
            maxUsers: dto.maxUsers,
            isActive: true,
            subscriptionStatus: 'active',
        });

        // 3. Generate API Key
        const keyResult = await this.clientsService.generateApiKey(Number(client.id));

        // 4. Generate Provision Token
        const tokenResult = await this.agentsService.generateToken({ clientId: String(client.id) });

        // 5. Generate Signed Download URL (uses 7-day expiration)
        const downloadUrl = this.downloadService.generateSetupDownloadUrl(tokenResult.token);

        // 6. Send Welcome Email with download CTA
        await this.emailService.sendInstallerPackage(dto.contactEmail, dto.name, downloadUrl);

        // 7. Update client settings tracking flags
        client.settings = {
            ...(client.settings || {}),
            welcomeSent: true,
        };
        await this.clientRepo.save(client);

        this.logger.log(`Onboarded client: ${dto.name} (ID: ${client.id}, Slug: ${slug})`);

        return {
            client,
            apiKey: keyResult.apiKey,
            token: tokenResult.token,
            downloadUrl,
        };
    }

    private generateSlug(name: string): string {
        return name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '');
    }
}
