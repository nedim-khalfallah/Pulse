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
    reviewStatus?: 'pending' | 'approved' | 'rejected';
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

        if (filters?.reviewStatus) {
            queryBuilder.andWhere('signature.reviewStatus = :reviewStatus', { reviewStatus: filters.reviewStatus });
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
        const [total, enabled, disabled, pending, approved, rejected] = await Promise.all([
            this.signaturesRepository.count(),
            this.signaturesRepository.count({ where: { isEnabled: true } }),
            this.signaturesRepository.count({ where: { isEnabled: false } }),
            this.signaturesRepository.count({ where: { reviewStatus: 'pending' } }),
            this.signaturesRepository.count({ where: { reviewStatus: 'approved' } }),
            this.signaturesRepository.count({ where: { reviewStatus: 'rejected' } }),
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

        return { total, enabled, disabled, pending, approved, rejected, byCategory, bySeverity };
    }

    /**
     * Return all signatures with review_status = 'pending' ordered oldest-first.
     */
    async findPending(): Promise<DetectionSignature[]> {
        return this.signaturesRepository.find({
            where: { reviewStatus: 'pending' },
            order: { createdAt: 'ASC' },
        });
    }

    /**
     * Approve a pending Sigma rule — set review_status=approved, is_enabled=true.
     */
    async approve(id: number, userId?: number): Promise<DetectionSignature> {
        const signature = await this.findOne(id);
        signature.reviewStatus = 'approved';
        signature.isEnabled    = true;
        signature.reviewedBy   = (userId ?? null) as any;
        signature.reviewedAt   = new Date();
        return this.signaturesRepository.save(signature);
    }

    /**
     * Reject a pending Sigma rule — set review_status=rejected, is_enabled=false.
     */
    async reject(id: number, userId?: number): Promise<DetectionSignature> {
        const signature = await this.findOne(id);
        signature.reviewStatus = 'rejected';
        signature.isEnabled    = false;
        signature.reviewedBy   = (userId ?? null) as any;
        signature.reviewedAt   = new Date();
        return this.signaturesRepository.save(signature);
    }
}
