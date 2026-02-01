import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import * as bcrypt from 'bcrypt';
import { User } from '../users/entities/user.entity';

@Injectable()
export class AuthService {
    constructor(
        private usersService: UsersService,
        private jwtService: JwtService,
    ) { }

    async validateUser(email: string, pass: string): Promise<any> {
        const user = await this.usersService.findByEmailWithClient(email);
        if (!user) return null;

        const { credentials } = await this.usersService.getUserWithCredentials(parseInt(user.id));
        if (user && credentials && await bcrypt.compare(pass, credentials.passwordHash)) {
            return user;
        }
        return null;
    }

    /**
     * Login and return JWT with clientId included in payload
     */
    async login(user: User) {
        const payload = {
            username: user.email,
            sub: user.id,
            clientId: user.clientId  // Include clientId in JWT
        };
        return {
            access_token: this.jwtService.sign(payload),
            user: {
                userId: user.id,
                email: user.email,
                fullName: user.fullName,
                clientId: user.clientId,
                clientName: user.client?.name || null,
            },
        };
    }

    async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<{ message: string }> {
        const { user, credentials } = await this.usersService.getUserWithCredentials(parseInt(userId));

        if (!user || !credentials) {
            throw new BadRequestException('User not found');
        }

        const isPasswordValid = await bcrypt.compare(currentPassword, credentials.passwordHash);
        if (!isPasswordValid) {
            throw new UnauthorizedException('Current password is incorrect');
        }

        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

        credentials.passwordHash = hashedPassword;
        credentials.passwordChangedAt = new Date();

        await this.usersService.updateCredentials(credentials);

        return { message: 'Password changed successfully' };
    }

    /**
     * Get user profile with client info
     */
    async getUserProfile(userId: string) {
        const user = await this.usersService.findOneWithClient(parseInt(userId));
        return {
            userId: user.id,
            email: user.email,
            fullName: user.fullName,
            clientId: user.clientId,
            clientName: user.client?.name || null,
        };
    }

    /**
     * Update user profile
     */
    async updateProfile(userId: string, data: { fullName?: string; email?: string }) {
        // We can reuse usersService.update, but we need to be careful about what we allow updating.
        // For now, allow name and email.
        const user = await this.usersService.update(parseInt(userId), data);
        return {
            message: 'Profile updated successfully',
            user: {
                userId: user.id,
                email: user.email,
                fullName: user.fullName,
                clientId: user.clientId,
            }
        };
    }
}

