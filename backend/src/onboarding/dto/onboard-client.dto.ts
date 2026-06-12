import { IsString, IsNotEmpty, IsOptional, IsEmail, IsNumber, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class OnboardClientDto {
    @ApiProperty({ description: 'The company or organization name', example: 'Acme Corp' })
    @IsString()
    @IsNotEmpty()
    name: string;

    @ApiProperty({ description: 'Contact email address for welcome and alerts', example: 'admin@acme.com' })
    @IsEmail()
    @IsNotEmpty()
    contactEmail: string;

    @ApiProperty({ description: 'Pricing Plan ID (optional)', example: 1, required: false })
    @IsOptional()
    @IsNumber()
    pricingPlanId?: number;

    @ApiProperty({ description: 'Subscription Plan (starter, business, enterprise)', example: 'business', required: false })
    @IsOptional()
    @IsString()
    subscriptionPlan?: string;

    @ApiProperty({ description: 'Maximum allowed sensors/agents', example: 10, required: false })
    @IsOptional()
    @IsNumber()
    @Min(1)
    maxSensors?: number;

    @ApiProperty({ description: 'Maximum allowed users', example: 5, required: false })
    @IsOptional()
    @IsNumber()
    @Min(1)
    maxUsers?: number;
}
