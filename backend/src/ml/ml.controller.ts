import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { MlService } from './ml.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('ml')
@Controller('ml')
@SkipThrottle()
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class MlController {
    constructor(private mlService: MlService) {}

    @Get('models')
    @ApiOperation({ summary: 'Get metadata for all deployed ML models' })
    getModels() {
        return this.mlService.getModelStatus();
    }

    @Get('models/:pipeline')
    @ApiOperation({ summary: 'Get metadata for a specific ML pipeline (network | host)' })
    getModelByPipeline(@Param('pipeline') pipeline: string) {
        return this.mlService.getModelByPipeline(pipeline);
    }
}
