import { IsString, IsNotEmpty, MaxLength, IsObject, IsOptional, IsInt } from 'class-validator';

export class CreateExclusionDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(255)
    name: string;

    @IsString()
    @IsOptional()
    description?: string;

    @IsInt()
    @IsOptional()
    clientId?: number | null;

    @IsInt()
    @IsOptional()
    sensorId?: number | null;

    @IsString()
    @IsOptional()
    ruleId?: string | null;

    @IsString()
    @IsOptional()
    mlClass?: string | null;

    @IsObject()
    @IsNotEmpty()
    conditions: any;

    @IsString()
    @IsOptional()
    source?: string;

    @IsString()
    @IsOptional()
    expiresAt?: string | null;
}
