import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DetectionSignature } from './entities/signature.entity';
import { SignaturesService } from './signatures.service';
import { SignaturesController } from './signatures.controller';

@Module({
    imports: [TypeOrmModule.forFeature([DetectionSignature])],
    controllers: [SignaturesController],
    providers: [SignaturesService],
})
export class SignaturesModule { }
