import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DashboardLayout } from './entities/dashboard.entity';

@Injectable()
export class DashboardService {
    constructor(
        @InjectRepository(DashboardLayout)
        private layoutsRepository: Repository<DashboardLayout>,
    ) { }

    async findByUser(userId: number): Promise<DashboardLayout[]> {
        return this.layoutsRepository.find({
            where: { userId },
            order: { isDefault: 'DESC', createdAt: 'ASC' },
        });
    }
}
