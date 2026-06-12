import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class OnboardingAuthGuard extends AuthGuard('jwt') {
    constructor(private readonly configService: ConfigService) {
        super();
    }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();

        // 1. Check Webhook Header Token Authentication
        const webhookToken = request.headers['x-onboarding-webhook-token'];
        const configuredToken = this.configService.get<string>('ONBOARDING_WEBHOOK_TOKEN') || 'default-webhook-secret';
        
        if (webhookToken && webhookToken === configuredToken) {
            request.isOnboardingWebhook = true;
            return true;
        }

        // 2. Fallback to standard JWT session verification
        try {
            const canActivateJwt = await super.canActivate(context);
            if (!canActivateJwt) {
                return false;
            }
        } catch (err) {
            return false;
        }

        // 3. Enforce superadmin role for user session auth
        const user = request.user;
        const roles = user?.roles || [];
        const userRoles = user?.userRoles || [];
        
        const isSuperAdmin = roles.includes('super_admin') || 
            userRoles.some((ur: any) => ur.role?.name === 'super_admin');

        return isSuperAdmin;
    }
}
