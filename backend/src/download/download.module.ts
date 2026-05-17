import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DownloadController } from './download.controller';
import { DownloadService } from './download.service';
import { ProvisionToken } from '../agents/entities/provision-token.entity';

@Module({
    imports: [TypeOrmModule.forFeature([ProvisionToken])],
    controllers: [DownloadController],
    providers: [DownloadService],
    exports: [DownloadService],   // exported so EmailService can call generateSetupDownloadUrl
})
export class DownloadModule {}
