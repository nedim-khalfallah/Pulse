import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';
import { EmailService } from '../email/email.service';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { User } from '../users/entities/user.entity';
import { validatePasswordPolicy } from './validators/password-policy';

@Injectable()
export class AuthService {
    constructor(
        private usersService: UsersService,
        private jwtService: JwtService,
        private emailService: EmailService,
        private configService: ConfigService,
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

        // Validate new password against policy
        validatePasswordPolicy(newPassword);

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

    /**
     * Request a password reset — generates a secure token, stores it hashed,
     * and sends a reset link via email. Always returns 200 to avoid email enumeration.
     */
    async requestPasswordReset(email: string): Promise<{ message: string; resetUrl?: string }> {
        const user = await this.usersService.findByEmail(email);
        const isDev = this.configService.get<string>('NODE_ENV') === 'development';
        let resetUrl: string | undefined;

        if (user) {
            const { credentials } = await this.usersService.getUserWithCredentials(parseInt(user.id));

            if (credentials) {
                // Generate a secure random token
                const rawToken = crypto.randomBytes(32).toString('hex');
                const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

                // Store hashed token with 1 hour expiry
                credentials.resetPasswordToken = tokenHash;
                credentials.resetPasswordExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
                await this.usersService.updateCredentials(credentials);

                // Build the reset URL
                const frontendUrl = this.configService.get<string>('FRONTEND_URL', 'https://pulse.mediterasec.com');
                resetUrl = `${frontendUrl}/reset-password?token=${rawToken}&email=${encodeURIComponent(email)}`;

                // Send reset email (non-blocking)
                this.emailService.sendPasswordResetEmail(email, user.fullName || 'User', resetUrl)
                    .catch(err => console.warn('[Auth] Password reset email failed (check EMAIL_PASSWORD in .env):', err?.message));
            }
        }

        return {
            message: 'If an account with that email exists, a reset link has been sent.',
            // In dev: return URL directly so you can test without email configured
            ...(isDev && resetUrl ? { resetUrl } : {}),
        };
    }

    /**
     * Reset password using a valid token
     */
    async resetPassword(email: string, token: string, newPassword: string): Promise<{ message: string }> {
        const user = await this.usersService.findByEmail(email);

        if (!user) {
            throw new BadRequestException('Invalid or expired reset token.');
        }

        const { credentials } = await this.usersService.getUserWithCredentials(parseInt(user.id));

        if (!credentials || !credentials.resetPasswordToken || !credentials.resetPasswordExpiresAt) {
            throw new BadRequestException('Invalid or expired reset token.');
        }

        // Check token expiry
        if (new Date() > credentials.resetPasswordExpiresAt) {
            throw new BadRequestException('Reset token has expired. Please request a new one.');
        }

        // Verify token matches (compare against stored hash)
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        if (tokenHash !== credentials.resetPasswordToken) {
            throw new BadRequestException('Invalid or expired reset token.');
        }

        // Validate new password
        validatePasswordPolicy(newPassword);

        // Hash and save new password, clear reset token
        credentials.passwordHash = await bcrypt.hash(newPassword, 10);
        credentials.passwordChangedAt = new Date();
        credentials.resetPasswordToken = null;
        credentials.resetPasswordExpiresAt = null;
        await this.usersService.updateCredentials(credentials);

        return { message: 'Password reset successfully. You can now log in.' };
    }
}
