import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { Client } from './entities/client.entity';
import { CreateClientDto } from './dto/create-client.dto';

@Injectable()
export class ClientsService {
    constructor(
        @InjectRepository(Client)
        private clientsRepository: Repository<Client>,
    ) { }

    async findAll(): Promise<Client[]> {
        return this.clientsRepository.find({
            where: { isActive: true, deletedAt: IsNull() },
            order: { name: 'ASC' },
        });
    }

    // For super admin - sees everything
    async findAllAdmin(): Promise<Client[]> {
        return this.clientsRepository.find({
            order: { name: 'ASC' },
            where: { deletedAt: IsNull() },
            relations: ['users']
        });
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
}
