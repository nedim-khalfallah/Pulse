import { Controller, Post, UseGuards, Request, Get, Body, Patch } from '@nestjs/common';
import { AuthService } from './auth.service';
import { ApiTags, ApiOperation, ApiBody } from '@nestjs/swagger';
import { LoginDto } from './dto/login.dto';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { Throttle, SkipThrottle } from '@nestjs/throttler';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
    constructor(private authService: AuthService) { }

    /**
     * Login endpoint with strict rate limiting to prevent brute-force attacks.
     */
    @UseGuards(LocalAuthGuard)
    @Post('login')
    @Throttle({
        short: { limit: 3, ttl: 1000 },     // 3 per second
        medium: { limit: 5, ttl: 60000 },   // 5 per minute
        long: { limit: 20, ttl: 3600000 },  // 20 per hour
    })
    @ApiOperation({ summary: 'Login with email and password' })
    @ApiBody({ type: LoginDto })
    async login(@Request() req) {
        return this.authService.login(req.user);
    }


    @UseGuards(JwtAuthGuard)
    @Get('profile')
    @ApiOperation({ summary: 'Get current user profile' })
    async getProfile(@Request() req) {
        const user = await this.authService.getUserProfile(req.user.sub);
        return user;
    }

    @UseGuards(JwtAuthGuard)
    @Patch('profile')
    @ApiOperation({ summary: 'Update user profile' })
    @ApiBody({ type: UpdateProfileDto })
    async updateProfile(@Request() req, @Body() updateProfileDto: UpdateProfileDto) {
        return this.authService.updateProfile(req.user.sub, updateProfileDto);
    }

    /**
     * Password change with strict rate limiting.
     */
    @UseGuards(JwtAuthGuard)
    @Post('change-password')
    @Throttle({
        short: { limit: 1, ttl: 1000 },
        medium: { limit: 3, ttl: 60000 },
        long: { limit: 10, ttl: 3600000 },
    })
    @ApiOperation({ summary: 'Change user password' })
    @ApiBody({ type: ChangePasswordDto })
    async changePassword(@Request() req, @Body() changePasswordDto: ChangePasswordDto) {
        return this.authService.changePassword(
            req.user.sub,
            changePasswordDto.currentPassword,
            changePasswordDto.newPassword
        );
    }

    /**
     * Request a password reset link — no auth required.
     */
    @Post('forgot-password')
    @Throttle({
        short: { limit: 1, ttl: 5000 },    // 1 per 5s
        medium: { limit: 3, ttl: 300000 },  // 3 per 5 min
        long: { limit: 5, ttl: 3600000 },   // 5 per hour
    })
    @ApiOperation({ summary: 'Request password reset email' })
    async forgotPassword(@Body('email') email: string) {
        return this.authService.requestPasswordReset(email);
    }

    /**
     * Reset password using token from email link.
     */
    @Post('reset-password')
    @Throttle({
        short: { limit: 3, ttl: 1000 },
        medium: { limit: 5, ttl: 60000 },
        long: { limit: 10, ttl: 3600000 },
    })
    @ApiOperation({ summary: 'Reset password with token' })
    async resetPassword(
        @Body('email') email: string,
        @Body('token') token: string,
        @Body('newPassword') newPassword: string,
    ) {
        return this.authService.resetPassword(email, token, newPassword);
    }
}
