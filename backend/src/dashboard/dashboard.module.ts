import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DashboardLayout } from './entities/dashboard.entity';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';

@Module({
    imports: [TypeOrmModule.forFeature([DashboardLayout])],
    controllers: [DashboardController],
    providers: [DashboardService],
})
export class DashboardModule { }
