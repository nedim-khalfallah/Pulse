import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountController } from './account.controller';
import { ClientsModule } from '../clients/clients.module';
import { SuperAdminModule } from '../superadmin/superadmin.module';
import { DownloadModule } from '../download/download.module';
import { AgentsModule } from '../agents/agents.module';
import { EmailModule } from '../email/email.module';
import { PaymentsModule } from '../payments/payments.module';
import { Sensor } from '../sensors/entities/sensor.entity';
import { User } from '../users/entities/user.entity';
import { Client } from '../clients/entities/client.entity';

@Module({
    imports: [
        ClientsModule,
        SuperAdminModule,
        DownloadModule,
        AgentsModule,
        EmailModule,
        PaymentsModule,
        TypeOrmModule.forFeature([Sensor, User, Client]),
    ],
    controllers: [AccountController],
})
export class AccountModule {}
