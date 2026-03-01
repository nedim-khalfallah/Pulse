import { IsString, IsNotEmpty, IsOptional, IsIn } from 'class-validator';

export class AutoRegisterSensorDto {
    @IsString()
    @IsNotEmpty()
    serialNumber: string;

    @IsString()
    @IsNotEmpty()
    clientSlug: string;

    @IsString()
    @IsNotEmpty()
    hostname: string;

    @IsString()
    @IsIn(['host_sensor', 'network_sensor', 'cloud_sensor'])
    sensorType: string;

    @IsString()
    @IsOptional()
    ipAddress?: string;

    @IsString()
    @IsOptional()
    macAddress?: string;

    @IsString()
    @IsOptional()
    softwareVersion?: string;

    @IsOptional()
    metadata?: Record<string, any>;
}
