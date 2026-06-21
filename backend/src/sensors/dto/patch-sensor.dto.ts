import { IsEnum, IsOptional } from 'class-validator';

const ENDPOINT_PROFILES = [
    'standard', 'developer_workstation', 'server',
    'domain_controller', 'jump_host', 'iot_device', 'kiosk',
] as const;

export class PatchSensorDto {
    @IsOptional()
    @IsEnum(ENDPOINT_PROFILES)
    endpointProfile?: string;
}
