import { IsDateString, IsIn, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class GenerateReportDto {
    @ApiProperty({ enum: ['csv', 'pdf'], default: 'csv' })
    @IsIn(['csv', 'pdf'])
    format: 'csv' | 'pdf';

    @ApiProperty({ required: false, example: '2026-01-01' })
    @IsOptional()
    @IsDateString()
    startDate?: string;

    @ApiProperty({ required: false, example: '2026-02-08' })
    @IsOptional()
    @IsDateString()
    endDate?: string;

    @ApiProperty({ required: false })
    @IsOptional()
    severity?: string;

    @ApiProperty({ required: false })
    @IsOptional()
    status?: string;
}
