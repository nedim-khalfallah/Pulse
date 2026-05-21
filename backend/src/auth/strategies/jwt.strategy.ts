import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../../users/users.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(
        configService: ConfigService,
        private usersService: UsersService,
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: configService.get<string>('JWT_SECRET') || 'secretKey',
        });
    }

    /**
     * Validates the JWT payload and returns a user object with roles and permissions.
     * This user object is attached to request.user by Passport.
     */
    async validate(payload: any) {
        try {
            const { user, roles, permissions } = await this.usersService.findByIdWithRolesAndPermissions(
                parseInt(payload.sub)
            );

            // DEBUG: Log what permissions are being loaded
            console.log(`[JWT DEBUG] User: ${user.email}, Roles: [${roles.join(', ')}], Permissions: [${permissions.join(', ')}]`);

            // Return enriched user object for guards to use
            return {
                sub: user.id,
                username: user.email,
                email: user.email,
                fullName: user.fullName,
                clientId: user.clientId,
                isActive: user.isActive,
                roles,        // Flat array of role names: ['admin', 'analyst']
                permissions,  // Flat array of permissions: ['users.read', 'alerts.write']
                userRoles: user.userRoles, // Keep original for backward compatibility
            };
        } catch (error) {
            console.error('[JWT Strategy Error]', error);
            throw new UnauthorizedException('Invalid or expired token');
        }
    }
}

