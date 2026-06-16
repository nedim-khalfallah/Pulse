import { Controller, Get, Post, Put, Patch, Delete, Param, Body, Query, UseGuards, Request, HttpCode, HttpStatus, BadRequestException, Res } from '@nestjs/common';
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

    @Get('pending')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'super_admin')
    @ApiOperation({ summary: 'List client exclusions pending approval' })
    async findPending(@Request() req) {
        const clientId = req.user.clientId;
        return this.exclusionsService.findPending(+clientId);
    }

    @Get('audit/export')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'super_admin')
    @ApiOperation({ summary: 'Export exclusions list as CSV' })
    async exportAuditLog(@Request() req, @Res() res) {
        const clientId = req.user.clientId;
        const userRoles: string[] = req.user.roles || [];
        const isSuperAdmin = userRoles.includes('super_admin') || 
            (req.user.userRoles && req.user.userRoles.some(ur => ur.role?.name === 'super_admin'));
        
        const csvContent = await this.exclusionsService.exportAuditLog(
            isSuperAdmin ? null : +clientId
        );

        const dateStr = new Date().toISOString().split('T')[0];
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="exclusions_audit_${dateStr}.csv"`);
        return res.send(csvContent);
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

    @Post(':id/approve-from-alert')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'super_admin')
    @ApiOperation({ summary: 'Approve an exclusion generated from an alert' })
    async approveFromAlert(@Param('id') id: string, @Request() req) {
        const clientId = req.user.clientId;
        const userId = req.user.sub;
        const userRoles: string[] = req.user.roles || [];
        const isSuperAdmin = userRoles.includes('super_admin') || 
            (req.user.userRoles && req.user.userRoles.some(ur => ur.role?.name === 'super_admin'));
        return this.exclusionsService.approveFromAlert(+id, +userId, +clientId, isSuperAdmin);
    }

    @Post(':id/reject-from-alert')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin', 'super_admin')
    @ApiOperation({ summary: 'Reject an exclusion generated from an alert' })
    async rejectFromAlert(@Param('id') id: string, @Request() req) {
        const clientId = req.user.clientId;
        const userRoles: string[] = req.user.roles || [];
        const isSuperAdmin = userRoles.includes('super_admin') || 
            (req.user.userRoles && req.user.userRoles.some(ur => ur.role?.name === 'super_admin'));
        await this.exclusionsService.rejectFromAlert(+id, +clientId, isSuperAdmin);
        return { message: 'Exclusion rejected and deleted' };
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
    async listGlobal(
        @Query('page') page?: number,
        @Query('limit') limit?: number,
    ) {
        return this.exclusionsService.listGlobal(
            page ? +page : 1,
            limit ? +limit : 100,
        );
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

    @Get('config/trusted-publishers')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'Get the list of trusted publishers' })
    async getTrustedPublishers() {
        return this.exclusionsService.getTrustedPublishers();
    }

    @Put('config/trusted-publishers')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'Update the list of trusted publishers' })
    async updateTrustedPublishers(@Body('publishers') publishers: string[], @Request() req) {
        const userId = req.user.sub;
        await this.exclusionsService.updateTrustedPublishers(publishers, +userId);
        return { message: 'Trusted publishers list updated successfully' };
    }

    @Get('config/lolbas-processes')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'Get the list of LOLBAS processes' })
    async getLoLBASProcesses() {
        return this.exclusionsService.getLoLBASProcesses();
    }

    @Put('config/lolbas-processes')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'Update the list of LOLBAS processes' })
    async updateLoLBASProcesses(@Body('processes') processes: string[], @Request() req) {
        const userId = req.user.sub;
        await this.exclusionsService.updateLoLBASProcesses(processes, +userId);
        return { message: 'LOLBAS processes list updated successfully' };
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

    @Post(':id/approve-promotion')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'Approve a cross-client promotion candidate' })
    async approvePromotion(@Param('id') id: string, @Request() req) {
        const userId = req.user.sub;
        await this.exclusionsService.approvePromotion(+id, +userId);
        return { message: 'Cross-client promotion approved and activated' };
    }

    @Post(':id/reject-promotion')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'Reject a cross-client promotion candidate' })
    async rejectPromotion(
        @Param('id') id: string,
        @Body('reason') reason: string,
        @Request() req
    ) {
        const userId = req.user.sub;
        await this.exclusionsService.rejectPromotion(+id, reason || '', +userId);
        return { message: 'Cross-client promotion candidate rejected' };
    }

    @Get(':id/suppressed-events')
    @UseGuards(JwtAuthGuard, SuperAdminGuard)
    @ApiOperation({ summary: 'Get audit logs of events suppressed by this exclusion' })
    async getSuppressedEvents(@Param('id') id: string) {
        return this.exclusionsService.getSuppressedEvents(+id);
    }
}
