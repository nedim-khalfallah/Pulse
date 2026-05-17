import { IsString, IsNotEmpty, IsOptional, IsEmail, IsNumber, Min, IsBoolean } from 'class-validator';

export class CreateClientDto {
    @IsString()
    @IsNotEmpty()
    name: string;

    @IsString()
    @IsNotEmpty()
    slug: string;

    @IsOptional()
    @IsEmail()
    contactEmail?: string;

    @IsOptional()
    @IsString()
    contactPhone?: string;

    @IsOptional()
    @IsString()
    address?: string;

    @IsOptional()
    @IsString()
    subscriptionPlan?: string;

    @IsOptional()
    @IsNumber()
    pricingPlanId?: number;

    @IsOptional()
    @IsString()
    subscriptionInterval?: string;

    @IsOptional()
    customPlanOverrides?: Record<string, any>;

    @IsOptional()
    @IsNumber()
    @Min(1)
    maxUsers?: number;

    @IsOptional()
    @IsNumber()
    @Min(1)
    maxSensors?: number;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;

    @IsOptional()
    @IsString()
    subscriptionStatus?: string;

    @IsOptional()
    @IsNumber()
    discountAmount?: number;

    @IsOptional()
    @IsString()
    discountType?: string;

    @IsOptional()
    addOns?: any[];
}
