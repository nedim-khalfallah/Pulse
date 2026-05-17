import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, IsAlphanumeric } from 'class-validator';

export class GenerateTokenDto {
    /**
     * The client (tenant) ID for whom the provision token is being generated.
     */
    @ApiProperty({ description: 'Client ID (tenant) to generate a token for', example: '42' })
    @IsString()
    clientId: string;
}
