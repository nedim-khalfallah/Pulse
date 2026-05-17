import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import type { CreateSignatureDto, UpdateSignatureDto, ReviewSignatureDto } from './dto/signature.dto';
import { SignaturesService, SignatureFilters } from './signatures.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../auth/guards/super-admin.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';

@ApiTags('signatures')
@Controller('signatures')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SuperAdminGuard, PermissionsGuard)
export class SignaturesController {
    constructor(private signaturesService: SignaturesService) { }

    @Get()
    @RequirePermissions('signatures.read')
    @ApiOperation({ summary: 'Get all detection signatures with filtering' })
    @ApiQuery({ name: 'category', required: false })
    @ApiQuery({ name: 'severity', required: false })
    @ApiQuery({ name: 'isEnabled', required: false })
    @ApiQuery({ name: 'search', required: false })
    @ApiQuery({ name: 'reviewStatus', required: false, enum: ['pending', 'approved', 'rejected'] })
    async findAll(
        @Query('category') category?: string,
        @Query('severity') severity?: string,
        @Query('isEnabled') isEnabled?: string,
        @Query('search') search?: string,
        @Query('reviewStatus') reviewStatus?: 'pending' | 'approved' | 'rejected',
    ) {
        const filters: SignatureFilters = {
            category,
            severity,
            isEnabled: isEnabled === 'true' ? true : isEnabled === 'false' ? false : undefined,
            search,
            reviewStatus,
        };
        return this.signaturesService.findAll(filters);
    }

    @Get('stats')
    @RequirePermissions('signatures.read')
    @ApiOperation({ summary: 'Get signature statistics' })
    async getStats() {
        return this.signaturesService.getStats();
    }

    @Get('pending')
    @RequirePermissions('signatures.read')
    @ApiOperation({ summary: 'Get all pending Sigma rules awaiting review' })
    async findPending() {
        return this.signaturesService.findPending();
    }

    @Get(':id')
    @RequirePermissions('signatures.read')
    @ApiOperation({ summary: 'Get signature by ID' })
    async findOne(@Param('id') id: string) {
        return this.signaturesService.findOne(+id);
    }

    @Post()
    @RequirePermissions('signatures.write')
    @ApiOperation({ summary: 'Create new detection signature' })
    async create(@Body() dto: CreateSignatureDto, @Request() req: any) {
        return this.signaturesService.create(dto, req.user?.id);
    }

    @Put(':id')
    @RequirePermissions('signatures.write')
    @ApiOperation({ summary: 'Update detection signature' })
    async update(
        @Param('id') id: string,
        @Body() dto: UpdateSignatureDto,
        @Request() req: any
    ) {
        return this.signaturesService.update(+id, dto, req.user?.id);
    }

    @Delete(':id')
    @RequirePermissions('signatures.delete')
    @ApiOperation({ summary: 'Delete detection signature' })
    async delete(@Param('id') id: string) {
        await this.signaturesService.delete(+id);
        return { message: 'Signature deleted successfully' };
    }

    @Put(':id/enable')
    @RequirePermissions('signatures.write')
    @ApiOperation({ summary: 'Enable signature globally' })
    async enable(@Param('id') id: string, @Request() req: any) {
        return this.signaturesService.enable(+id, req.user?.id);
    }

    @Put(':id/disable')
    @RequirePermissions('signatures.write')
    @ApiOperation({ summary: 'Disable signature globally' })
    async disable(@Param('id') id: string, @Request() req: any) {
        return this.signaturesService.disable(+id, req.user?.id);
    }

    // ── Sigma review workflow endpoints ─────────────────────────────────

    @Put(':id/approve')
    @RequirePermissions('signatures.write')
    @ApiOperation({ summary: 'Approve a pending Sigma rule — enables it in the rule engine' })
    async approve(
        @Param('id') id: string,
        @Body() _dto: ReviewSignatureDto,
        @Request() req: any,
    ) {
        return this.signaturesService.approve(+id, req.user?.id);
    }

    @Put(':id/reject')
    @RequirePermissions('signatures.write')
    @ApiOperation({ summary: 'Reject a pending Sigma rule — keeps it disabled' })
    async reject(
        @Param('id') id: string,
        @Body() _dto: ReviewSignatureDto,
        @Request() req: any,
    ) {
        return this.signaturesService.reject(+id, req.user?.id);
    }
}
