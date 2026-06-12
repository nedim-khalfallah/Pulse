import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards, Request, HttpCode, HttpStatus, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ExclusionsService } from './exclusions.service';
import { CreateExclusionDto } from './dto/create-exclusion.dto';
import { UpdateExclusionDto } from './dto/update-exclusion.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SuperAdminGuard } from '../auth/guards/super-admin.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@ApiTags('exclusions')
@Controller('exclusions')
@ApiBearerAuth()
export class ExclusionsController {
    constructor(private exclusionsService: ExclusionsService) { }

    @Get()
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('analyst', 'admin', 'super_admin')
    @ApiOperation({ summary: "List client's exclusions + globals" })
    async findAll(@Request() req) {
        const clientId = req.user.clientId;
        return this.exclusionsService.findAll(+clientId);
    }

    @Post()
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'super_admin')
    @ApiOperation({ summary: 'Create client exclusion' })
    async create(@Body() dto: CreateExclusionDto, @Request() req) {
        const clientId = req.user.clientId;
        const userId = req.user.sub;
        return this.exclusionsService.create({
            ...dto,
            clientId: +clientId,
        }, +userId);
    }

    @Patch(':id')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'super_admin')
    @ApiOperation({ summary: 'Update exclusion' })
    async update(
        @Param('id') id: string,
        @Body() dto: UpdateExclusionDto,
        @Request() req
    ) {
        const clientId = req.user.clientId;
        const userRoles: string[] = req.user.roles || [];
        const isSuperAdmin = userRoles.includes('super_admin') || 
            (req.user.userRoles && req.user.userRoles.some(ur => ur.role?.name === 'super_admin'));
        return this.exclusionsService.update(+id, dto, +clientId, isSuperAdmin);
    }

    @Delete(':id')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'super_admin')
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({ summary: 'Delete exclusion' })
    async remove(@Param('id') id: string, @Request() req) {
        const clientId = req.user.clientId;
        const userRoles: string[] = req.user.roles || [];
        const isSuperAdmin = userRoles.includes('super_admin') || 
            (req.user.userRoles && req.user.userRoles.some(ur => ur.role?.name === 'super_admin'));
        await this.exclusionsService.remove(+id, +clientId, isSuperAdmin);
    }

    @Post('from-alert/:alertId')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('analyst', 'admin', 'super_admin')
    @ApiOperation({ summary: 'Generate draft exclusion from an alert' })
    async generateFromAlert(@Param('alertId') alertId: string, @Request() req) {
        const clientId = req.user.clientId;
        return this.exclusionsService.generateFromAlert(+alertId, +clientId);
    }

    @Get(':id/impact')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('analyst', 'admin', 'super_admin')
    @ApiOperation({ summary: 'Get historical impact report for an exclusion' })
    async getImpact(@Param('id') id: string, @Request() req) {
        const clientId = req.user.clientId;
        const userRoles: string[] = req.user.roles || [];
        const isSuperAdmin = userRoles.includes('super_admin') || 
            (req.user.userRoles && req.user.userRoles.some(ur => ur.role?.name === 'super_admin'));
        return this.exclusionsService.getImpact(+id, +clientId, isSuperAdmin);
    }

    @Post('draft/impact')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('analyst', 'admin', 'super_admin')
    @ApiOperation({ summary: 'Get historical impact report for draft conditions' })
    async getDraftImpact(@Body('conditions') conditions: any, @Request() req) {
        const clientId = req.user.clientId;
        return this.exclusionsService.getDraftImpact(conditions, +clientId);
    }

    // ── Super Admin Only Endpoints ─────────────────────────────────────

    @Get('superadmin/enricher/stats')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'Get auto-enrichment statistics' })
    async getEnricherStats() {
        return this.exclusionsService.getEnricherStats();
    }

    @Get('global/list')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'List all global exclusions' })
    async listGlobal() {
        return this.exclusionsService.listGlobal();
    }

    @Post('global/create')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'Create a global exclusion' })
    async createGlobal(@Body() dto: CreateExclusionDto, @Request() req) {
        const userId = req.user.sub;
        return this.exclusionsService.createGlobal(dto, +userId);
    }

    @Post('global/kill-switch')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'Toggle the auto-enriched kill switch' })
    async toggleKillSwitch(
        @Body('enabled') enabled: boolean,
        @Body('reason') reason: string,
        @Request() req
    ) {
        const userId = req.user.sub;
        if (typeof enabled !== 'boolean') {
            throw new BadRequestException('Enabled status must be a boolean');
        }
        await this.exclusionsService.toggleKillSwitch(enabled, reason || '', +userId);
        return { message: `Kill switch toggled to ${enabled}` };
    }

    @Post(':id/approve-vt')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'Approve a VirusTotal auto-enrichment candidate' })
    async approveVtPending(@Param('id') id: string, @Request() req) {
        const userId = req.user.sub;
        await this.exclusionsService.approveVtPending(+id, +userId);
        return { message: 'Exclusion approved and activated' };
    }

    @Post(':id/reject-vt')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'Reject a VirusTotal auto-enrichment candidate' })
    async rejectVtPending(
        @Param('id') id: string,
        @Body('reason') reason: string,
        @Request() req
    ) {
        const userId = req.user.sub;
        await this.exclusionsService.rejectVtPending(+id, reason || '', +userId);
        return { message: 'Exclusion rejected' };
    }
}
