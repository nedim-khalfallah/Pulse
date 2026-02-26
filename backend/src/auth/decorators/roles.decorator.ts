import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/**
 * Decorator to specify required roles for an endpoint.
 * User must have at least one of the specified roles.
 * 
 * @example
 * @Roles('admin', 'super_admin')
 * @Delete(':id')
 * remove() { ... }
 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
