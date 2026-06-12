import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClientExclusion } from './entities/exclusion.entity';
import { ExclusionsService } from './exclusions.service';
import { ExclusionsController } from './exclusions.controller';

@Module({
    imports: [TypeOrmModule.forFeature([ClientExclusion])],
    controllers: [ExclusionsController],
    providers: [ExclusionsService],
    exports: [ExclusionsService],
})
export class ExclusionsModule {}
