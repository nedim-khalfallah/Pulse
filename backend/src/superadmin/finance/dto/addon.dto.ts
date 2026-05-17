import { IsNotEmpty, IsString, IsNumber, IsOptional } from 'class-validator';
import { ApiProperty, PartialType } from '@nestjs/swagger';

export class CreateAddonDto {
    @ApiProperty({ example: 'cold-storage' })
    @IsString()
    @IsNotEmpty()
    key: string;

    @ApiProperty({ example: 'Log Cold Storage' })
    @IsString()
    @IsNotEmpty()
    name: string;

    @ApiProperty({ example: 5.0 })
    @IsNumber()
    @IsNotEmpty()
    price: number;

    @ApiProperty({ example: 'mo', required: false })
    @IsString()
    @IsOptional()
    interval?: string;
}

export class UpdateAddonDto extends PartialType(CreateAddonDto) {}
