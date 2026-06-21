import { IsEnum, IsOptional, IsString } from 'class-validator';

export class SubmitMlFeedbackDto {
    @IsEnum(['true_positive', 'false_positive', 'uncertain'])
    analystLabel: string;

    @IsOptional()
    @IsString()
    notes?: string;
}
