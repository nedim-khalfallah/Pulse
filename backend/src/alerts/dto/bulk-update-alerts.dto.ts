import { IsArray, IsNumber, IsObject, IsOptional, IsString, IsEnum, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateFields {
    @IsOptional()
    @IsEnum(['open', 'investigating', 'resolved', 'false_positive'])
    currentState?: string;

    @IsOptional()
    @IsNumber()
    assignedTo?: number;

    @IsOptional()
    @IsString()
    notes?: string;
}

export class BulkUpdateAlertsDto {
    @IsArray()
    @IsNumber({}, { each: true })
    alertIds: number[];

    @ValidateNested()
    @Type(() => UpdateFields)
    updates: UpdateFields;
}
