import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';

/**
 * Decorator to specify required permissions for an endpoint.
 * 
 * @example
 * @RequirePermissions('users.read')
 * @Get()
 * findAll() { ... }
 * 
 * @example
 * @RequirePermissions('users.write', 'users.delete')
 * @Delete(':id')
 * remove() { ... }
 */
export const RequirePermissions = (...permissions: string[]) =>
    SetMetadata(PERMISSIONS_KEY, permissions);
