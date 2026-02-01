import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DetectionSignature } from './entities/signature.entity';

@Injectable()
export class SignaturesService {
    constructor(
        @InjectRepository(DetectionSignature)
        private signaturesRepository: Repository<DetectionSignature>,
    ) { }

    async findAll(): Promise<DetectionSignature[]> {
        return this.signaturesRepository.find({
            where: { isEnabled: true },
            order: { severity: 'DESC', createdAt: 'DESC' },
        });
    }

    async findOne(id: number): Promise<DetectionSignature> {
        const signature = await this.signaturesRepository.findOne({ where: { id } });
        if (!signature) {
            throw new NotFoundException(`DetectionSignature with ID ${id} not found`);
        }
        return signature;
    }
}
