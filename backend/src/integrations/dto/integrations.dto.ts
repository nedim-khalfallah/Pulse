import { IsString, IsEnum, IsOptional, IsBoolean, IsObject } from 'class-validator';
import { IntegrationType } from '../entities/integration.entity';

export class CreateIntegrationDto {
    @IsString()
    name: string;

    @IsOptional()
    @IsString()
    description?: string;

    @IsEnum(IntegrationType)
    type: IntegrationType;

    @IsObject()
    config: Record<string, any>;

    @IsOptional()
    @IsObject()
    eventFilters?: {
        severities?: string[];
        categories?: string[];
        states?: string[];
    };

    @IsOptional()
    @IsBoolean()
    isEnabled?: boolean;
}

export class UpdateIntegrationDto {
    @IsOptional()
    @IsString()
    name?: string;

    @IsOptional()
    @IsString()
    description?: string;

    @IsOptional()
    @IsObject()
    config?: Record<string, any>;

    @IsOptional()
    @IsObject()
    eventFilters?: Record<string, any>;

    @IsOptional()
    @IsBoolean()
    isEnabled?: boolean;
}

export class TestIntegrationDto {
    @IsOptional()
    @IsObject()
    testPayload?: Record<string, any>;
}
