import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsNumber, IsArray, IsString, IsOptional } from 'class-validator';

export class TelemetryEventDto {
    @ApiProperty()
    @IsNotEmpty()
    @IsString()
    eventType: string;

    @ApiProperty()
    @IsNotEmpty()
    payload: any;

    @ApiProperty()
    @IsNotEmpty()
    eventTimestamp: Date;
}

export class CreateTelemetryBatchDto {
    @ApiProperty()
    @IsNotEmpty()
    @IsString()
    sensorSerialNumber: string;

    @ApiProperty()
    @IsNumber()
    batchSequence: number;

    @ApiProperty({ type: [TelemetryEventDto] })
    @IsArray()
    events: TelemetryEventDto[];
}
