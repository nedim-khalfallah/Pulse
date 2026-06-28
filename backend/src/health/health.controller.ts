import { Controller, Get, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { HealthService } from './health.service';

@ApiTags('Health')
@ApiBearerAuth()
@Controller('health')
@UseGuards(JwtAuthGuard, RolesGuard)
export class HealthController {
    constructor(private readonly healthService: HealthService) {}

    @Get()
    @Roles('analyst', 'admin', 'super_admin')
    @ApiOperation({ summary: 'Get security health score and pillar details' })
    async getHealthScore(@Request() req: any) {
        const clientId = req.user.clientId;
        // Fall back to client 1 (MediteraSec Demo / System default) if client context is not defined (e.g., superadmin)
        const targetClientId = clientId ? parseInt(clientId, 10) : 1;
        return this.healthService.getHealthScore(targetClientId);
    }
}
