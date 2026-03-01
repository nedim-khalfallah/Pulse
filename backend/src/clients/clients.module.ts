import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { Client } from './entities/client.entity';
import { ClientsService } from './clients.service';
import { ClientsController, PublicClientsController } from './clients.controller';
import { EmailModule } from '../email/email.module';

@Module({
    imports: [TypeOrmModule.forFeature([Client]), EmailModule, ConfigModule],
    controllers: [ClientsController, PublicClientsController],
    providers: [ClientsService],
    exports: [ClientsService],
})
export class ClientsModule { }
