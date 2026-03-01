import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GlobalConfig } from './entities/global-config.entity';
import { GlobalConfigService } from './global-config.service';
import { GlobalConfigController } from './global-config.controller';

@Module({
    imports: [TypeOrmModule.forFeature([GlobalConfig])],
    controllers: [GlobalConfigController],
    providers: [GlobalConfigService],
    exports: [GlobalConfigService],
})
export class GlobalConfigModule { }
