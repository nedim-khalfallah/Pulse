import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Observable } from 'rxjs';

/**
 * Guard to protect super admin routes
 * Only allows users with 'superadmin' role
 */
@Injectable()
export class SuperAdminGuard implements CanActivate {
    canActivate(
        context: ExecutionContext,
    ): boolean | Promise<boolean> | Observable<boolean> {
        const request = context.switchToHttp().getRequest();
        const user = request.user;

        if (!user) {
            throw new ForbiddenException('Authentication required');
        }

        // Check if user has super admin role
        if (!user.userRoles || user.userRoles.length === 0) {
            throw new ForbiddenException('Super admin access required');
        }

        const hasSuperAdminRole = user.userRoles.some(ur => ur.role?.name === 'super_admin');

        if (!hasSuperAdminRole) {
            throw new ForbiddenException('Super admin access required');
        }

        return true;
    }
}
