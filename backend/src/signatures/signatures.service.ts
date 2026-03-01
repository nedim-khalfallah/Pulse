import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Like } from 'typeorm';
import { DetectionSignature } from './entities/signature.entity';
import { CreateSignatureDto, UpdateSignatureDto } from './dto/signature.dto';

export interface SignatureFilters {
    category?: string;
    severity?: string;
    isEnabled?: boolean;
    search?: string;
}

@Injectable()
export class SignaturesService {
    constructor(
        @InjectRepository(DetectionSignature)
        private signaturesRepository: Repository<DetectionSignature>,
    ) { }

    async findAll(filters?: SignatureFilters): Promise<DetectionSignature[]> {
        const queryBuilder = this.signaturesRepository.createQueryBuilder('signature');

        if (filters?.category) {
            queryBuilder.andWhere('signature.category = :category', { category: filters.category });
        }

        if (filters?.severity) {
            queryBuilder.andWhere('signature.severity = :severity', { severity: filters.severity });
        }

        if (filters?.isEnabled !== undefined) {
            queryBuilder.andWhere('signature.isEnabled = :isEnabled', { isEnabled: filters.isEnabled });
        }

        if (filters?.search) {
            queryBuilder.andWhere(
                '(signature.signatureName LIKE :search OR signature.description LIKE :search)',
                { search: `%${filters.search}%` }
            );
        }

        queryBuilder.orderBy('signature.createdAt', 'DESC');

        return queryBuilder.getMany();
    }

    async findOne(id: number): Promise<DetectionSignature> {
        const signature = await this.signaturesRepository.findOne({ where: { id } });
        if (!signature) {
            throw new NotFoundException(`DetectionSignature with ID ${id} not found`);
        }
        return signature;
    }

    async create(dto: CreateSignatureDto, userId?: number): Promise<DetectionSignature> {
        const signature = this.signaturesRepository.create({
            ...dto,
            createdBy: userId,
            updatedBy: userId,
        });

        return this.signaturesRepository.save(signature);
    }

    async update(id: number, dto: UpdateSignatureDto, userId?: number): Promise<DetectionSignature> {
        const signature = await this.findOne(id);

        Object.assign(signature, {
            ...dto,
            updatedBy: userId,
        });

        return this.signaturesRepository.save(signature);
    }

    async delete(id: number): Promise<void> {
        const signature = await this.findOne(id);
        await this.signaturesRepository.remove(signature);
    }

    async enable(id: number, userId?: number): Promise<DetectionSignature> {
        return this.update(id, { isEnabled: true }, userId);
    }

    async disable(id: number, userId?: number): Promise<DetectionSignature> {
        return this.update(id, { isEnabled: false }, userId);
    }

    async getStats() {
        const [total, enabled, disabled] = await Promise.all([
            this.signaturesRepository.count(),
            this.signaturesRepository.count({ where: { isEnabled: true } }),
            this.signaturesRepository.count({ where: { isEnabled: false } }),
        ]);

        const byCategory = await this.signaturesRepository
            .createQueryBuilder('signature')
            .select('signature.category', 'category')
            .addSelect('COUNT(*)', 'count')
            .groupBy('signature.category')
            .getRawMany();

        const bySeverity = await this.signaturesRepository
            .createQueryBuilder('signature')
            .select('signature.severity', 'severity')
            .addSelect('COUNT(*)', 'count')
            .groupBy('signature.severity')
            .getRawMany();

        return {
            total,
            enabled,
            disabled,
            byCategory,
            bySeverity,
        };
    }
}
