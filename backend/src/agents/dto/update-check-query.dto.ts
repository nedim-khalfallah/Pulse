import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class UpdateCheckQueryDto {
    @ApiProperty({ description: 'Agent serial number or UUID', example: 'agent-nxgac4kn' })
    @IsString()
    agent_id: string;

    @ApiProperty({ description: 'Current installed version', example: '1.0.0' })
    @IsString()
    @Matches(/^\d+\.\d+\.\d+$/, { message: 'current_version must be semver (e.g. 1.0.0)' })
    current_version: string;
}
