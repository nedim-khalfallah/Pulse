import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateProfileDto {
    @ApiProperty({ description: 'User full name', required: false })
    @IsOptional()
    @IsString()
    @MinLength(2)
    fullName?: string;

    @ApiProperty({ description: 'User email address', required: false })
    @IsOptional()
    @IsEmail()
    email?: string;
}
