import { IsString, MinLength, MaxLength, Matches, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ChangePasswordDto {
    @ApiProperty({ description: 'Current password for verification' })
    @IsString()
    @IsNotEmpty({ message: 'Current password is required' })
    @MaxLength(128, { message: 'Password must not exceed 128 characters' })
    currentPassword: string;

    @ApiProperty({ description: 'New password (min 8 chars, must include uppercase, lowercase, number, and special character)', minLength: 8 })
    @IsString()
    @IsNotEmpty({ message: 'New password is required' })
    @MinLength(8, { message: 'Password must be at least 8 characters long' })
    @MaxLength(128, { message: 'Password must not exceed 128 characters' })
    @Matches(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/,
        { message: 'Password must include uppercase, lowercase, number, and special character (@$!%*?&)' }
    )
    newPassword: string;
}

