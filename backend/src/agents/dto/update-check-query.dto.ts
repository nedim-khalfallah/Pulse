import { ApiProperty } from '@nestjs/swagger';
import { IsUUID, IsString, Matches } from 'class-validator';

export class UpdateCheckQueryDto {
    @ApiProperty({ description: 'Agent UUID returned from provisioning', example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479' })
    @IsUUID()
    agent_id: string;

    @ApiProperty({ description: 'Current installed version', example: '1.0.0' })
    @IsString()
    @Matches(/^\d+\.\d+\.\d+$/, { message: 'current_version must be semver (e.g. 1.0.0)' })
    current_version: string;
}
