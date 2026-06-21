import { Controller, Get, Param, UseGuards, Req, ForbiddenException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { MlService } from './ml.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ClientsService } from '../clients/clients.service';

@ApiTags('ml')
@Controller('ml')
@SkipThrottle()
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class MlController {
    constructor(
        private mlService: MlService,
        private clientsService: ClientsService,
    ) {}

    private async checkMlEnabled(clientId: string | number) {
        if (!clientId) {
            throw new ForbiddenException('Client ID is missing.');
        }
        const features = await this.clientsService.getResolvedFeatures(+clientId);
        if (!features.mlEnabled) {
            throw new ForbiddenException('ML features are disabled for this client plan.');
        }
    }

    @Get('models')
    @ApiOperation({ summary: 'Get metadata for all deployed ML models' })
    async getModels(@Req() req: any) {
        await this.checkMlEnabled(req.user.clientId);
        return this.mlService.getModelStatus();
    }

    @Get('models/:pipeline')
    @ApiOperation({ summary: 'Get metadata for a specific ML pipeline (network | host)' })
    async getModelByPipeline(@Req() req: any, @Param('pipeline') pipeline: string) {
        await this.checkMlEnabled(req.user.clientId);
        return this.mlService.getModelByPipeline(pipeline);
    }
}
