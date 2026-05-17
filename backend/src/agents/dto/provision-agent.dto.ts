import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, Length } from 'class-validator';

export class ProvisionAgentDto {
    /**
     * The plaintext provision token read from pulse_token.txt by the WPF wizard.
     * Must be a 48-character alphanumeric string.
     */
    @ApiProperty({
        description: 'Plaintext provision token (48-char alphanumeric)',
        example: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKL',
    })
    @IsString()
    @IsNotEmpty()
    @Length(48, 48)
    token: string;
}
