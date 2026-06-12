import {
    Controller,
    Post,
    Get,
    Param,
    Body,
    Res,
    UseGuards,
    Request,
    NotFoundException,
    Logger,
    Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import type { Response } from 'express';
import { ReportsService } from './reports.service';
import { GenerateReportDto } from './dto/generate-report.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import * as fs from 'fs';

@ApiTags('reports')
@Controller('reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ReportsController {
    private readonly logger = new Logger(ReportsController.name);

    constructor(private reportsService: ReportsService) { }

    @Post('alerts')
    @RequirePermissions('reports.create')
    @ApiOperation({ summary: 'Generate alerts report' })
    async generateAlertsReport(
        @Request() req,
        @Body() dto: GenerateReportDto,
        @Res() res: Response,
    ) {
        const clientId = req.user.clientId;
        this.logger.log(`Generating alerts report for client ${clientId}`);

        try {
            const filepath = await this.reportsService.generateAlertsReport(clientId, dto);
            const filename = filepath.split('/').pop() || filepath.split('\\').pop();

            // Stream the file
            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

            const fileStream = fs.createReadStream(filepath);
            fileStream.pipe(res);

            fileStream.on('end', () => {
                // Clean up file after download (optional)
                // fs.unlinkSync(filepath);
            });
        } catch (error) {
            this.logger.error(`Failed to generate alerts report: ${error.message}`);
            res.status(500).json({ error: 'Failed to generate report' });
        }
    }

    @Post('sensors')
    @RequirePermissions('reports.create')
    @ApiOperation({ summary: 'Generate sensors report' })
    async generateSensorsReport(
        @Request() req,
        @Body() dto: GenerateReportDto,
        @Res() res: Response,
    ) {
        const clientId = req.user.clientId;
        this.logger.log(`Generating sensors report for client ${clientId}`);

        try {
            const filepath = await this.reportsService.generateSensorsReport(clientId, dto);
            const filename = filepath.split('/').pop() || filepath.split('\\').pop();

            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

            const fileStream = fs.createReadStream(filepath);
            fileStream.pipe(res);

            fileStream.on('end', () => {
                // Clean up file after download (optional)
                // fs.unlinkSync(filepath);
            });
        } catch (error) {
            this.logger.error(`Failed to generate sensors report: ${error.message}`);
            res.status(500).json({ error: 'Failed to generate report' });
        }
    }

    @Get('statistics')
    @RequirePermissions('reports.read')
    @ApiOperation({ summary: 'Get statistics summary' })
    async getStatistics(@Request() req) {
        const clientId = req.user.clientId;

        const stats = await this.reportsService.getStatisticsSummary(clientId);

        return stats;
    }

    @Get('security-summary')
    @RequirePermissions('reports.read')
    @ApiOperation({ summary: 'Get security summary report' })
    async getSecuritySummary(
        @Request() req,
        @Query('startDate') startDateStr?: string,
        @Query('endDate') endDateStr?: string,
    ) {
        const clientId = req.user.clientId;
        const fromDate = startDateStr ? new Date(startDateStr) : undefined;
        const toDate = endDateStr ? new Date(endDateStr) : undefined;
        return await this.reportsService.getSecuritySummary(clientId, fromDate, toDate);
    }

    @Get('posture-compliance')
    @RequirePermissions('reports.read')
    @ApiOperation({ summary: 'Get posture compliance report' })
    async getPostureCompliance(@Request() req) {
        const clientId = req.user.clientId;
        return await this.reportsService.getPostureCompliance(clientId);
    }

    @Get('audit-trail')
    @RequirePermissions('reports.read')
    @ApiOperation({ summary: 'Get workspace audit trail report' })
    async getAuditTrail(@Request() req) {
        const clientId = req.user.clientId;
        return await this.reportsService.getAuditTrail(clientId);
    }

    @Get('incident/:alertId')
    @RequirePermissions('reports.read')
    @ApiOperation({ summary: 'Get detailed incident report' })
    async getIncidentReport(@Request() req, @Param('alertId') alertId: string) {
        const clientId = req.user.clientId;
        return await this.reportsService.getIncidentReport(clientId, +alertId);
    }

    @Post('cleanup')
    @RequirePermissions('reports.delete')
    @ApiOperation({ summary: 'Clean up old report files' })
    async cleanupReports() {
        await this.reportsService.cleanupOldReports();
        return { message: 'Old reports cleaned up successfully' };
    }
}
