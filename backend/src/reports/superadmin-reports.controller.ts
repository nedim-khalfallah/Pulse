import {
    Controller,
    Post,
    Get,
    Delete,
    Param,
    Body,
    Query,
    Res,
    UseGuards,
    Request,
    StreamableFile,
    NotFoundException,
    Logger,
    ParseIntPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import type { Response } from 'express';
import { ReportsService } from './reports.service';
import { CreateReportDto, ReportFilterDto } from './dto/reports.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../auth/guards/super-admin.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import * as fs from 'fs';
import { createReadStream } from 'fs';

@ApiTags('superadmin/reports')
@Controller('superadmin/reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SuperAdminGuard, PermissionsGuard)
export class SuperAdminReportsController {
    private readonly logger = new Logger(SuperAdminReportsController.name);

    constructor(private reportsService: ReportsService) { }

    @Post()
    @RequirePermissions('reports.write')
    @ApiOperation({ summary: 'Create a new report' })
    async create(@Body() createReportDto: CreateReportDto, @Request() req) {
        this.logger.log(`Creating report: ${createReportDto.name}`);
        return await this.reportsService.createSystemReport(createReportDto, req.user.id);
    }

    @Get()
    @RequirePermissions('reports.read')
    @ApiOperation({ summary: 'Get all reports' })
    async findAll(@Query() filters: ReportFilterDto) {
        return await this.reportsService.findAllSystemReports(filters);
    }

    @Get(':id')
    @RequirePermissions('reports.read')
    @ApiOperation({ summary: 'Get report by ID' })
    async findOne(@Param('id', ParseIntPipe) id: number) {
        return await this.reportsService.findOneSystemReport(id);
    }

    @Get(':id/download')
    @RequirePermissions('reports.read')
    @ApiOperation({ summary: 'Download report file' })
    async download(
        @Param('id', ParseIntPipe) id: number,
        @Res({ passthrough: true }) res: Response,
    ): Promise<StreamableFile> {
        this.logger.log(`Downloading report ${id}`);

        const { filePath, fileName } = await this.reportsService.getReportFile(id);

        if (!fs.existsSync(filePath)) {
            throw new NotFoundException('Report file not found');
        }

        const file = createReadStream(filePath);
        const stats = fs.statSync(filePath);

        res.set({
            'Content-Type': this.getContentType(fileName),
            'Content-Disposition': `attachment; filename="${fileName}"`,
            'Content-Length': stats.size,
        });

        return new StreamableFile(file);
    }

    @Delete(':id')
    @RequirePermissions('reports.delete')
    @ApiOperation({ summary: 'Delete a report' })
    async remove(@Param('id', ParseIntPipe) id: number) {
        this.logger.log(`Deleting report ${id}`);
        await this.reportsService.removeSystemReport(id);
        return { message: 'Report deleted successfully' };
    }

    private getContentType(fileName: string): string {
        if (fileName.endsWith('.csv')) return 'text/csv';
        if (fileName.endsWith('.json')) return 'application/json';
        if (fileName.endsWith('.pdf')) return 'application/pdf';
        if (fileName.endsWith('.html')) return 'text/html';
        return 'application/octet-stream';
    }
}
