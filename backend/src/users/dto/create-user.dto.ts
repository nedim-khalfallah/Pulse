import { IsEmail, IsNotEmpty, IsString, MinLength, MaxLength, IsOptional, Matches, IsBoolean } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateUserDto {
    @ApiProperty({ example: 'user@example.com' })
    @IsEmail({}, { message: 'Please provide a valid email address' })
    @IsNotEmpty({ message: 'Email is required' })
    @MaxLength(254, { message: 'Email must not exceed 254 characters' })
    email: string;

    @ApiProperty({ example: 'John Doe' })
    @IsString({ message: 'Full name must be a string' })
    @IsNotEmpty({ message: 'Full name is required' })
    @MinLength(2, { message: 'Full name must be at least 2 characters' })
    @MaxLength(100, { message: 'Full name must not exceed 100 characters' })
    @Matches(/^[a-zA-Z\s\-'.]+$/, { message: 'Full name can only contain letters, spaces, hyphens, apostrophes, and periods' })
    fullName: string;

    @ApiProperty({ example: 'SecurePass123!', required: false })
    @IsOptional()
    @IsString()
    @MinLength(8, { message: 'Password must be at least 8 characters' })
    @MaxLength(128, { message: 'Password must not exceed 128 characters' })
    password?: string;

    @ApiProperty({ example: '1', required: false })
    @IsOptional()
    @IsString()
    clientId?: string;

    @ApiProperty({ example: '2', required: false })
    @IsOptional()
    @IsString()
    roleId?: string;

    @ApiProperty({ example: true, required: false })
    @IsOptional()
    @IsBoolean()
    mustChangePassword?: boolean;
}

