import { Test, TestingModule } from '@nestjs/testing';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';
import { ConfigService } from '@nestjs/config';

describe('OnboardingController', () => {
    let controller: OnboardingController;
    let mockOnboardingService: any;
    let mockConfigService: any;

    beforeEach(async () => {
        mockOnboardingService = {
            onboardNewClient: jest.fn(),
        };

        mockConfigService = {
            get: jest.fn().mockReturnValue('webhook-secret-token'),
        };

        const module: TestingModule = await Test.createTestingModule({
            controllers: [OnboardingController],
            providers: [
                { provide: OnboardingService, useValue: mockOnboardingService },
                { provide: ConfigService, useValue: mockConfigService },
                // Mock JWT Strategy dependencies if needed, but since we test the controller class 
                // directly without launching the full HTTP server, guards are not automatically executed.
            ],
        }).compile();

        controller = module.get<OnboardingController>(OnboardingController);
    });

    it('should call onboardingService.onboardNewClient with dto properties', async () => {
        const dto = {
            name: 'Acme Corp',
            contactEmail: 'admin@acme.com',
            subscriptionPlan: 'starter',
        };

        const mockResponse = {
            client: { id: '12', name: 'Acme Corp', slug: 'acme-corp' },
            apiKey: 'apiKey-abc',
            token: 'token-abc',
            downloadUrl: 'http://localhost/download/setup?token=token-abc',
        };

        mockOnboardingService.onboardNewClient.mockResolvedValue(mockResponse);

        const result = await controller.onboardClient(dto);

        expect(mockOnboardingService.onboardNewClient).toHaveBeenCalledWith(dto);
        expect(result).toEqual(mockResponse);
    });
});
