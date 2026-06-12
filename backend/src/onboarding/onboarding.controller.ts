import { Controller, Post, Body, Headers, UseGuards, Logger } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiHeader, ApiBearerAuth } from '@nestjs/swagger';
import { OnboardingService } from './onboarding.service';
import { OnboardClientDto } from './dto/onboard-client.dto';
import { OnboardingAuthGuard } from './guards/onboarding-auth.guard';

@ApiTags('onboarding')
@Controller('onboarding')
export class OnboardingController {
    private readonly logger = new Logger(OnboardingController.name);

    constructor(private readonly onboardingService: OnboardingService) {}

    @Post('onboard')
    @UseGuards(OnboardingAuthGuard)
    @ApiBearerAuth()
    @ApiHeader({
        name: 'x-onboarding-webhook-token',
        required: false,
        description: 'Secret token for payment gateway webhook authorization',
    })
    @ApiOperation({
        summary: 'Onboard a new customer tenant (called by webhook or superadmin dashboard)',
        description: 'Creates a client record, generates API key + provision token, and sends welcome email.',
    })
    @ApiResponse({ status: 201, description: 'Client onboarded successfully' })
    @ApiResponse({ status: 401, description: 'Authentication failed' })
    @ApiResponse({ status: 403, description: 'Forbidden: Superadmin rights required' })
    async onboardClient(@Body() dto: OnboardClientDto) {
        this.logger.log(`Onboarding request received for client: ${dto.name}`);
        return this.onboardingService.onboardNewClient(dto);
    }
}
