import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class DashboardReadOnlyGuard implements CanActivate {
    constructor(private readonly dataSource: DataSource) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const user = request.user;

        // If not authenticated or no client ID (e.g. public routes, api key auth), let it pass
        if (!user || !user.clientId) {
            return true;
        }

        // Bypassed methods (read-only queries)
        const method = request.method;
        if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
            return true;
        }

        // Super admins can perform actions even on read-only tenants
        const isSuperAdmin = 
            (user.roles && user.roles.includes('super_admin')) || 
            (user.userRoles && user.userRoles.some((ur: any) => ur.role?.name === 'super_admin'));
        
        if (isSuperAdmin) {
            return true;
        }

        // Load the client and check dashboardReadOnly flag
        const result = await this.dataSource.query(
            `SELECT dashboard_read_only FROM clients WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
            [user.clientId.toString()]
        );

        if (result && result.length > 0 && result[0].dashboard_read_only) {
            throw new ForbiddenException(
                'Your dashboard is in read-only mode due to subscription grace period restrictions. Please update your billing details.'
            );
        }

        return true;
    }
}
