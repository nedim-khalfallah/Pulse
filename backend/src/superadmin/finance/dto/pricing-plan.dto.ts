import { IsNotEmpty, IsString, IsNumber, IsBoolean, IsOptional, IsEnum } from 'class-validator';
import { ApiProperty, PartialType } from '@nestjs/swagger';

export class CreatePricingPlanDto {
    @ApiProperty({ example: 'Starter' })
    @IsString()
    @IsNotEmpty()
    name: string;

    @ApiProperty({ example: 99 })
    @IsNumber()
    @IsNotEmpty()
    price: number;

    @ApiProperty({ example: 'mo', required: false })
    @IsString()
    @IsOptional()
    interval?: string;

    @ApiProperty({ example: 10, required: false })
    @IsNumber()
    @IsOptional()
    sensors?: number;

    @ApiProperty({ example: 5, required: false })
    @IsNumber()
    @IsOptional()
    users?: number;

    @ApiProperty({ example: false, required: false })
    @IsBoolean()
    @IsOptional()
    ml?: boolean;

    @ApiProperty({ example: true, required: false })
    @IsBoolean()
    @IsOptional()
    rules?: boolean;

    @ApiProperty({ example: 30, required: false })
    @IsNumber()
    @IsOptional()
    logVisibilityPeriodDays?: number;

    @ApiProperty({ example: false, required: false })
    @IsBoolean()
    @IsOptional()
    coldStorageEnabled?: boolean;

    @ApiProperty({ example: false, required: false })
    @IsBoolean()
    @IsOptional()
    mlLatestAccess?: boolean;

    @ApiProperty({ example: 'latest', required: false })
    @IsString()
    @IsOptional()
    maxAgentVersion?: string;

    @ApiProperty({ example: 'active', required: false })
    @IsString()
    @IsOptional()
    status?: string;

    @ApiProperty({ example: 'text-brand-sage bg-brand-sage/10 border-brand-sage/20', required: false })
    @IsString()
    @IsOptional()
    color?: string;
}

export class UpdatePricingPlanDto extends PartialType(CreatePricingPlanDto) {}
