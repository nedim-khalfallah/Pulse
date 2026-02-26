import { IsString, IsNotEmpty, IsEnum, IsOptional, IsObject, IsDateString, IsArray, IsNumber } from 'class-validator';
import { ReportType, ReportFormat } from '../entities/report.entity';

export class ReportParametersDto {
    @IsOptional()
    @IsDateString()
    startDate?: string;

    @IsOptional()
    @IsDateString()
    endDate?: string;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    clientIds?: string[];

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    severities?: string[];

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    statuses?: string[];

    @IsOptional()
    @IsNumber()
    limit?: number;
}

export class CreateReportDto {
    @IsString()
    @IsNotEmpty()
    name: string;

    @IsEnum(ReportType)
    type: ReportType;

    @IsEnum(ReportFormat)
    format: ReportFormat;

    @IsOptional()
    @IsObject()
    parameters?: ReportParametersDto;
}

export class ReportFilterDto {
    @IsOptional()
    @IsEnum(ReportType)
    type?: ReportType;

    @IsOptional()
    @IsEnum(ReportFormat)
    format?: ReportFormat;

    @IsOptional()
    @IsDateString()
    startDate?: string;

    @IsOptional()
    @IsDateString()
    endDate?: string;

    @IsOptional()
    @IsNumber()
    limit?: number;
}
