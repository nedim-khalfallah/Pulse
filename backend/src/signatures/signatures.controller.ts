import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { SignaturesService } from './signatures.service';

@ApiTags('signatures')
@Controller('signatures')
export class SignaturesController {
    constructor(private signaturesService: SignaturesService) { }

    @Get()
    @ApiOperation({ summary: 'Get all detection signatures' })
    findAll() {
        return this.signaturesService.findAll();
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get signature by ID' })
    findOne(@Param('id') id: string) {
        return this.signaturesService.findOne(+id);
    }
}
