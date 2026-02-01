import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsOptional, IsEnum, IsIP } from 'class-validator';

export enum SensorType {
    HOST_SENSOR = 'host_sensor',
    NETWORK_SENSOR = 'network_sensor',
    CLOUD_SENSOR = 'cloud_sensor',
}

export class RegisterSensorDto {
    @ApiProperty({ example: 'SN-12345678' })
    @IsString()
    @IsNotEmpty()
    serialNumber: string;

    @ApiProperty({ example: 'sensor-host-01' })
    @IsString()
    @IsNotEmpty()
    hostname: string;

    @ApiProperty({ enum: SensorType })
    @IsEnum(SensorType)
    sensorType: SensorType;

    @ApiProperty({ example: '1.0.0' })
    @IsString()
    @IsOptional()
    softwareVersion?: string;

    @ApiProperty({ example: '192.168.1.10' })
    @IsIP()
    @IsOptional()
    ipAddress?: string;

    @ApiProperty({ example: '00:11:22:33:44:55' })
    @IsString()
    @IsOptional()
    macAddress?: string;

    @ApiProperty({ example: { os: 'windows', arhc: 'x64' } })
    @IsOptional()
    metadata?: any;
}
