import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThreatIntelService } from './threat-intel.service';
import { ThreatIntelController } from './threat-intel.controller';
import { AuthModule } from '../auth/auth.module';
import { Client } from '../clients/entities/client.entity';

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([Client]),
  ],
  controllers: [ThreatIntelController],
  providers: [ThreatIntelService],
  exports: [ThreatIntelService],
})
export class ThreatIntelModule {}

