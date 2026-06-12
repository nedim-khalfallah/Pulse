import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { Client } from './entities/client.entity';
import { ClientsService } from './clients.service';
import { ClientsController, PublicClientsController } from './clients.controller';
import { EmailModule } from '../email/email.module';
import { AgentsModule } from '../agents/agents.module';
import { DownloadModule } from '../download/download.module';
import { SubscriptionMonitorService } from './subscription-monitor.service';

@Module({
    imports: [
        TypeOrmModule.forFeature([Client]),
        EmailModule,
        ConfigModule,
        AgentsModule,
        DownloadModule,
    ],
    controllers: [ClientsController, PublicClientsController],
    providers: [ClientsService, SubscriptionMonitorService],
    exports: [ClientsService],
})
export class ClientsModule { }
