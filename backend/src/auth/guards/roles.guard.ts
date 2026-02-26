import {
    Injectable,
    CanActivate,
    ExecutionContext,
    ForbiddenException,
    Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * Guard that checks if the authenticated user has at least one of the required roles.
 * 
 * @example
 * @UseGuards(JwtAuthGuard, RolesGuard)
 * @Roles('admin', 'super_admin')
 * @Delete(':id')
 * remove() { ... }
 */
@Injectable()
export class RolesGuard implements CanActivate {
    private readonly logger = new Logger(RolesGuard.name);

    constructor(private reflector: Reflector) { }

    canActivate(context: ExecutionContext): boolean {
        // Get required roles from decorator metadata
        const requiredRoles = this.reflector.getAllAndOverride<string[]>(
            ROLES_KEY,
            [context.getHandler(), context.getClass()],
        );

        // If no roles are required, allow access
        if (!requiredRoles || requiredRoles.length === 0) {
            return true;
        }

        const request = context.switchToHttp().getRequest();
        const user = request.user;

        if (!user) {
            this.logger.warn('RolesGuard: No user in request');
            throw new ForbiddenException('Authentication required');
        }

        // Get user roles from the request (attached by JWT strategy)
        const userRoles: string[] = user.roles || [];

        // Check if user has at least one of the required roles
        const hasRole = requiredRoles.some((role) => userRoles.includes(role));

        if (!hasRole) {
            this.logger.warn(
                `User ${user.sub} denied access. Required roles: [${requiredRoles.join(', ')}], Has: [${userRoles.join(', ')}]`,
            );
            throw new ForbiddenException(
                `Insufficient role. Required: ${requiredRoles.join(' or ')}`,
            );
        }

        return true;
    }
}
