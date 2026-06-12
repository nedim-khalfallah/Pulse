import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { Client } from '../clients/entities/client.entity';
import { OnboardingService } from './onboarding.service';
import { OnboardingController } from './onboarding.controller';
import { OnboardingAuthGuard } from './guards/onboarding-auth.guard';
import { ClientsModule } from '../clients/clients.module';
import { AgentsModule } from '../agents/agents.module';
import { EmailModule } from '../email/email.module';
import { DownloadModule } from '../download/download.module';

@Module({
    imports: [
        TypeOrmModule.forFeature([Client]),
        ConfigModule,
        ClientsModule,
        AgentsModule,
        EmailModule,
        DownloadModule,
    ],
    controllers: [OnboardingController],
    providers: [OnboardingService, OnboardingAuthGuard],
    exports: [OnboardingService],
})
export class OnboardingModule {}
