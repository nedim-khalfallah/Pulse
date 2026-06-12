import { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';
import { OnboardingAuthGuard } from './onboarding-auth.guard';

describe('OnboardingAuthGuard', () => {
    let guard: OnboardingAuthGuard;
    let mockConfigService: any;

    beforeEach(() => {
        mockConfigService = {
            get: jest.fn().mockImplementation((key) => {
                if (key === 'ONBOARDING_WEBHOOK_TOKEN') return 'valid-webhook-secret';
                return null;
            }),
        };
        guard = new OnboardingAuthGuard(mockConfigService);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should allow activation when webhook token header matches', async () => {
        const mockRequest = {
            headers: {
                'x-onboarding-webhook-token': 'valid-webhook-secret',
            },
        };
        const mockContext = {
            switchToHttp: () => ({
                getRequest: () => mockRequest,
            }),
        } as unknown as ExecutionContext;

        const result = await guard.canActivate(mockContext);
        expect(result).toBe(true);
        expect((mockRequest as any).isOnboardingWebhook).toBe(true);
    });

    it('should fall back to JWT and deny access if webhook token fails and user is not super_admin', async () => {
        const mockRequest = {
            headers: {
                'x-onboarding-webhook-token': 'invalid-token',
            },
            user: {
                roles: ['admin'], // Not super_admin
                userRoles: [],
            },
        };
        const mockContext = {
            switchToHttp: () => ({
                getRequest: () => mockRequest,
            }),
        } as unknown as ExecutionContext;

        // Mock super.canActivate on AuthGuard prototype
        jest.spyOn(AuthGuard('jwt').prototype, 'canActivate').mockResolvedValue(true);

        const result = await guard.canActivate(mockContext);
        expect(result).toBe(false);
    });

    it('should fall back to JWT and allow access if webhook token fails and user is super_admin', async () => {
        const mockRequest = {
            headers: {},
            user: {
                roles: ['super_admin'],
                userRoles: [],
            },
        };
        const mockContext = {
            switchToHttp: () => ({
                getRequest: () => mockRequest,
            }),
        } as unknown as ExecutionContext;

        // Mock super.canActivate on AuthGuard prototype
        jest.spyOn(AuthGuard('jwt').prototype, 'canActivate').mockResolvedValue(true);

        const result = await guard.canActivate(mockContext);
        expect(result).toBe(true);
    });
});
