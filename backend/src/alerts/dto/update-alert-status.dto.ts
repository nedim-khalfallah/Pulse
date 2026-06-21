import { IsEnum, IsOptional, IsString } from 'class-validator';

const ALERT_STATES = [
    'new', 'needs_review', 'acknowledged', 'investigating',
    'resolved', 'false_positive', 'suppressed',
] as const;

export class UpdateAlertStatusDto {
    @IsEnum(ALERT_STATES)
    status: string;

    @IsOptional()
    @IsString()
    reason?: string;
}
