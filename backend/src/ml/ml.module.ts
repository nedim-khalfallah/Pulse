import { Module } from '@nestjs/common';
import { MlController } from './ml.controller';
import { MlService } from './ml.service';
import { ClientsModule } from '../clients/clients.module';

@Module({
    imports: [ClientsModule],
    controllers: [MlController],
    providers: [MlService],
    exports: [MlService],
})
export class MlModule {}
