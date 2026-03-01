import {
    Injectable,
    CanActivate,
    ExecutionContext,
    ForbiddenException,
    Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';

/**
 * Guard that checks if the authenticated user has the required permissions.
 * 
 * Permissions are loaded from the user's roles during JWT validation
 * and attached to the request user object.
 * 
 * @example
 * @UseGuards(JwtAuthGuard, PermissionsGuard)
 * @RequirePermissions('users.write')
 * @Post()
 * create() { ... }
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
    private readonly logger = new Logger(PermissionsGuard.name);

    constructor(private reflector: Reflector) { }

    canActivate(context: ExecutionContext): boolean {
        // Get required permissions from decorator metadata
        const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
            PERMISSIONS_KEY,
            [context.getHandler(), context.getClass()],
        );

        // If no permissions are required, allow access
        if (!requiredPermissions || requiredPermissions.length === 0) {
            return true;
        }

        const request = context.switchToHttp().getRequest();
        const user = request.user;

        if (!user) {
            this.logger.warn('PermissionsGuard: No user in request');
            throw new ForbiddenException('Authentication required');
        }

        // SuperAdmin bypass: Users with super_admin role have access to everything
        const userRoles: string[] = user.roles || [];
        if (userRoles.includes('super_admin')) {
            this.logger.log(`SuperAdmin ${user.email} bypassing permission check for: [${requiredPermissions.join(', ')}]`);
            return true;
        }

        // Get user permissions from the request (attached by JWT strategy)
        const userPermissions: string[] = user.permissions || [];

        // Check if user has at least one of the required permissions
        const hasPermission = requiredPermissions.some((permission) =>
            userPermissions.includes(permission),
        );

        if (!hasPermission) {
            this.logger.warn(
                `User ${user.sub} denied access. Required: [${requiredPermissions.join(', ')}], Has: [${userPermissions.join(', ')}]`,
            );
            throw new ForbiddenException(
                `Insufficient permissions. Required: ${requiredPermissions.join(' or ')}`,
            );
        }

        return true;
    }
}
