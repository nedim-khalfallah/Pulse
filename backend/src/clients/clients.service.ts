import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, ILike } from 'typeorm';
import { Client } from './entities/client.entity';
import { CreateClientDto } from './dto/create-client.dto';
import { EmailService } from '../email/email.service';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

@Injectable()
export class ClientsService {
    constructor(
        @InjectRepository(Client)
        private clientsRepository: Repository<Client>,
        private emailService: EmailService,
        private configService: ConfigService,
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
            relations: ['users'],
        });
    }

    async softDelete(id: number): Promise<void> {
        const client = await this.findOne(id);
        await this.clientsRepository.softDelete(client.id);
    }

    async activate(id: number): Promise<Client> {
        await this.clientsRepository.update(id, { isActive: true });
        return this.findOne(id);
    }

    async deactivate(id: number): Promise<Client> {
        await this.clientsRepository.update(id, { isActive: false });
        return this.findOne(id);
    }

    async findOne(id: number): Promise<Client> {
        const client = await this.clientsRepository.findOne({
            where: { id: id.toString(), deletedAt: IsNull() }
        });
        if (!client) {
            throw new NotFoundException(`Client with ID ${id} not found`);
        }
        return client;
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
        const client = this.clientsRepository.create(createClientDto);
        return this.clientsRepository.save(client);
    }

    async update(id: number, updateData: Partial<Client>): Promise<Client> {
        await this.clientsRepository.update(id, updateData);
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

        const backendUrl = this.configService.get<string>('BACKEND_URL', 'http://localhost:3001');

        return this.emailService.sendInstallerPackage(
            recipientEmail,
            client.name,
            client.slug,
            client.apiKey,
            backendUrl,
        );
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
