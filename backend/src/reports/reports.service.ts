import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { createObjectCsvWriter } from 'csv-writer';
import * as path from 'path';
import * as fs from 'fs';
import { Alert } from '../alerts/entities/alert.entity';
import { Sensor } from '../sensors/entities/sensor.entity';
import { Client } from '../clients/entities/client.entity';
import { Report, ReportType, ReportFormat, ReportStatus } from './entities/report.entity';
import { CreateReportDto, ReportParametersDto, ReportFilterDto } from './dto/reports.dto';
import { GenerateReportDto } from './dto/generate-report.dto';

@Injectable()
export class ReportsService {
    private readonly logger = new Logger(ReportsService.name);
    private readonly reportsDir = path.join(process.cwd(), 'reports');

    constructor(
        @InjectRepository(Alert)
        private alertsRepository: Repository<Alert>,
        @InjectRepository(Sensor)
        private sensorsRepository: Repository<Sensor>,
        @InjectRepository(Client)
        private clientsRepository: Repository<Client>,
        @InjectRepository(Report)
        private reportsRepository: Repository<Report>,
    ) {
        // Ensure reports directory exists
        if (!fs.existsSync(this.reportsDir)) {
            fs.mkdirSync(this.reportsDir, { recursive: true });
        }
    }

    /**
     * Generate alerts report in CSV format
     */
    async generateAlertsReport(clientId: string, dto: GenerateReportDto): Promise<string> {
        this.logger.log(`Generating alerts report for client ${clientId}`);

        // Build query
        const query: any = { clientId };

        if (dto.startDate && dto.endDate) {
            query.createdAt = Between(new Date(dto.startDate), new Date(dto.endDate));
        }

        if (dto.severity) {
            query.severity = dto.severity;
        }

        if (dto.status) {
            query.status = dto.status;
        }

        // Fetch alerts
        const alerts = await this.alertsRepository.find({
            where: query,
            order: { createdAt: 'DESC' },
        });

        this.logger.log(`Found ${alerts.length} alerts for report`);

        if (dto.format === 'csv') {
            return this.generateAlertsCSV(alerts, clientId);
        }

        // PDF generation would go here
        throw new Error('PDF format not yet implemented');
    }

    /**
     * Generate sensors report in CSV format
     */
    async generateSensorsReport(clientId: string, dto: GenerateReportDto): Promise<string> {
        this.logger.log(`Generating sensors report for client ${clientId}`);

        const query: any = { clientId };

        if (dto.status) {
            query.status = dto.status;
        }

        const sensors = await this.sensorsRepository.find({
            where: query,
            order: { createdAt: 'DESC' },
        });

        this.logger.log(`Found ${sensors.length} sensors for report`);

        if (dto.format === 'csv') {
            return this.generateSensorsCSV(sensors, clientId);
        }

        throw new Error('PDF format not yet implemented');
    }

    /**
     * Generate CSV file for alerts
     */
    private async generateAlertsCSV(alerts: Alert[], clientId: string): Promise<string> {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `alerts-report-${clientId}-${timestamp}.csv`;
        const filepath = path.join(this.reportsDir, filename);

        const csvWriter = createObjectCsvWriter({
            path: filepath,
            header: [
                { id: 'id', title: 'Alert ID' },
                { id: 'title', title: 'Title' },
                { id: 'description', title: 'Description' },
                { id: 'severity', title: 'Severity' },
                { id: 'currentState', title: 'Status' },
                { id: 'sensorId', title: 'Sensor ID' },
                { id: 'signatureId', title: 'Signature ID' },
                { id: 'assignedTo', title: 'Assigned To' },
                { id: 'createdAt', title: 'Created At' },
                { id: 'updatedAt', title: 'Updated At' },
            ],
        });

        const records = alerts.map((alert) => ({
            id: alert.id,
            title: alert.title,
            description: alert.description || '',
            severity: alert.severity,
            currentState: alert.currentState,
            sensorId: alert.sensorId || '',
            signatureId: alert.signatureId || '',
            assignedTo: alert.assignedTo || '',
            createdAt: alert.createdAt.toISOString(),
            updatedAt: alert.updatedAt.toISOString(),
        }));

        await csvWriter.writeRecords(records);

        this.logger.log(`Alert CSV report generated: ${filename}`);
        return filepath;
    }

    /**
     * Generate CSV file for sensors
     */
    private async generateSensorsCSV(sensors: Sensor[], clientId: string): Promise<string> {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `sensors-report-${clientId}-${timestamp}.csv`;
        const filepath = path.join(this.reportsDir, filename);

        const csvWriter = createObjectCsvWriter({
            path: filepath,
            header: [
                { id: 'id', title: 'Sensor ID' },
                { id: 'serialNumber', title: 'Serial Number' },
                { id: 'hostname', title: 'Hostname' },
                { id: 'sensorType', title: 'Type' },
                { id: 'status', title: 'Status' },
                { id: 'ipAddress', title: 'IP Address' },
                { id: 'macAddress', title: 'MAC Address' },
                { id: 'softwareVersion', title: 'Software Version' },
                { id: 'lastSeenAt', title: 'Last Seen' },
                { id: 'lastHeartbeatAt', title: 'Last Heartbeat' },
                { id: 'createdAt', title: 'Created At' },
            ],
        });

        const records = sensors.map((sensor) => ({
            id: sensor.id,
            serialNumber: sensor.serialNumber,
            hostname: sensor.hostname,
            sensorType: sensor.sensorType,
            status: sensor.status,
            ipAddress: sensor.ipAddress || '',
            macAddress: sensor.macAddress || '',
            softwareVersion: sensor.softwareVersion || '',
            lastSeenAt: sensor.lastSeenAt ? sensor.lastSeenAt.toISOString() : '',
            lastHeartbeatAt: sensor.lastHeartbeatAt ? sensor.lastHeartbeatAt.toISOString() : '',
            createdAt: sensor.createdAt.toISOString(),
        }));

        await csvWriter.writeRecords(records);

        this.logger.log(`Sensor CSV report generated: ${filename}`);
        return filepath;
    }

    /**
     * Get statistics summary
     */
    async getStatisticsSummary(clientId: string, startDate?: Date, endDate?: Date) {
        const query: any = { clientId };

        if (startDate && endDate) {
            query.createdAt = Between(startDate, endDate);
        }

        const alerts = await this.alertsRepository.find({ where: query });
        const sensors = await this.sensorsRepository.find({ where: { clientId } });

        // Alert statistics
        const alertStats = {
            total: alerts.length,
            critical: alerts.filter((a) => a.severity === 'critical').length,
            high: alerts.filter((a) => a.severity === 'high').length,
            medium: alerts.filter((a) => a.severity === 'medium').length,
            low: alerts.filter((a) => a.severity === 'low').length,
            open: alerts.filter((a) => a.currentState === 'open').length,
            investigating: alerts.filter((a) => a.currentState === 'investigating').length,
            resolved: alerts.filter((a) => a.currentState === 'resolved').length,
            falsePositive: alerts.filter((a) => a.currentState === 'false_positive').length,
        };

        // Sensor statistics
        const sensorStats = {
            total: sensors.length,
            active: sensors.filter((s) => s.status === 'active').length,
            inactive: sensors.filter((s) => s.status === 'inactive').length,
            warning: sensors.filter((s) => s.status === 'warning').length,
            maintenance: sensors.filter((s) => s.status === 'maintenance').length,
        };

        return {
            period: {
                start: startDate?.toISOString(),
                end: endDate?.toISOString(),
            },
            alerts: alertStats,
            sensors: sensorStats,
        };
    }

    /**
     * Clean up old report files (older than 24 hours)
     */
    async cleanupOldReports(): Promise<void> {
        const files = fs.readdirSync(this.reportsDir);
        const now = Date.now();
        const maxAge = 24 * 60 * 60 * 1000; // 24 hours

        for (const file of files) {
            const filepath = path.join(this.reportsDir, file);
            const stats = fs.statSync(filepath);
            const fileAge = now - stats.mtimeMs;

            if (fileAge > maxAge) {
                fs.unlinkSync(filepath);
                this.logger.log(`Deleted old report: ${file}`);
            }
        }
    }

    // ============================================
    // SuperAdmin System-Wide Reports Methods
    // ============================================

    async createSystemReport(createReportDto: CreateReportDto, userId: number): Promise<Report> {
        const report = this.reportsRepository.create({
            ...createReportDto,
            requestedBy: userId,
            status: ReportStatus.PENDING,
        });

        const savedReport = await this.reportsRepository.save(report);

        // Generate report asynchronously
        this.generateSystemReportAsync(savedReport.id).catch(error => {
            this.logger.error(`Failed to generate system report ${savedReport.id}:`, error);
        });

        return savedReport;
    }

    async findAllSystemReports(filters?: ReportFilterDto): Promise<Report[]> {
        const query = this.reportsRepository.createQueryBuilder('report');

        if (filters?.type) {
            query.andWhere('report.type = :type', { type: filters.type });
        }

        if (filters?.format) {
            query.andWhere('report.format = :format', { format: filters.format });
        }

        if (filters?.startDate) {
            query.andWhere('report.created_at >= :startDate', { startDate: filters.startDate });
        }

        if (filters?.endDate) {
            query.andWhere('report.created_at <= :endDate', { endDate: filters.endDate });
        }

        if (filters?.limit) {
            query.limit(filters.limit);
        }

        query.orderBy('report.created_at', 'DESC');

        return await query.getMany();
    }

    async findOneSystemReport(id: number): Promise<Report> {
        const report = await this.reportsRepository.findOne({ where: { id } });

        if (!report) {
            throw new NotFoundException(`Report with ID ${id} not found`);
        }

        return report;
    }

    async removeSystemReport(id: number): Promise<void> {
        const report = await this.findOneSystemReport(id);

        // Delete file if exists
        if (report.filePath && fs.existsSync(report.filePath)) {
            fs.unlinkSync(report.filePath);
        }

        await this.reportsRepository.remove(report);
    }

    async getReportFile(id: number): Promise<{ filePath: string; fileName: string }> {
        const report = await this.findOneSystemReport(id);

        if (report.status !== ReportStatus.COMPLETED) {
            throw new BadRequestException('Report is not yet completed');
        }

        if (!report.filePath || !fs.existsSync(report.filePath)) {
            throw new NotFoundException('Report file not found');
        }

        const fileName = `${report.name.replace(/[^a-z0-9]/gi, '_')}_${report.id}.${report.format}`;

        return {
            filePath: report.filePath,
            fileName,
        };
    }

    private async generateSystemReportAsync(reportId: number): Promise<void> {
        const report = await this.findOneSystemReport(reportId);

        try {
            // Update status to generating
            report.status = ReportStatus.GENERATING;
            await this.reportsRepository.save(report);

            // Get report data
            const data = await this.getSystemReportData(report.type, report.parameters);

            // Generate file based on format
            let filePath: string;
            switch (report.format) {
                case ReportFormat.JSON:
                    filePath = await this.exportSystemReportToJSON(data, report);
                    break;
                case ReportFormat.CSV:
                    filePath = await this.exportSystemReportToCSV(data, report);
                    break;
                case ReportFormat.HTML:
                    filePath = await this.exportSystemReportToHTML(data, report);
                    break;
                case ReportFormat.PDF:
                    filePath = await this.exportSystemReportToPDF(data, report);
                    break;
                default:
                    throw new Error(`Unsupported format: ${report.format}`);
            }

            // Update report status
            const fileStats = fs.statSync(filePath);
            report.status = ReportStatus.COMPLETED;
            report.filePath = filePath;
            report.fileSizeBytes = fileStats.size;
            report.generatedAt = new Date();
            report.errorMessage = null;

            await this.reportsRepository.save(report);
            this.logger.log(`System report ${reportId} generated successfully`);

        } catch (error) {
            this.logger.error(`System report ${reportId} generation failed:`, error);
            report.status = ReportStatus.FAILED;
            report.errorMessage = error.message;
            await this.reportsRepository.save(report);
        }
    }

    private async getSystemReportData(type: ReportType, parameters: ReportParametersDto | null): Promise<any> {
        const params = parameters || {};
        const startDate = params.startDate ? new Date(params.startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const endDate = params.endDate ? new Date(params.endDate) : new Date();

        switch (type) {
            case ReportType.SYSTEM_HEALTH:
                return await this.generateSystemHealthData(startDate, endDate);
            case ReportType.ALERTS_SUMMARY:
                return await this.generateSystemAlertsSummary(startDate, endDate, params);
            case ReportType.SENSOR_STATUS:
                return await this.generateSystemSensorStatus(startDate, endDate, params);
            case ReportType.CLIENT_ACTIVITY:
                return await this.generateClientActivityData(startDate, endDate, params);
            default:
                throw new Error(`Unsupported report type: ${type}`);
        }
    }

    private async generateSystemHealthData(startDate: Date, endDate: Date): Promise<any> {
        const [totalAlerts, totalSensors, totalClients] = await Promise.all([
            this.alertsRepository.count({
                where: { createdAt: Between(startDate, endDate) }
            }),
            this.sensorsRepository.count(),
            this.clientsRepository.count(),
        ]);

        const alertsBySeverity = await this.alertsRepository
            .createQueryBuilder('alert')
            .select('alert.severity', 'severity')
            .addSelect('COUNT(*)', 'count')
            .where('alert.createdAt BETWEEN :startDate AND :endDate', { startDate, endDate })
            .groupBy('alert.severity')
            .getRawMany();

        const activeSensors = await this.sensorsRepository.count({
            where: { status: 'active' }
        });

        return {
            reportTitle: 'System Health Report',
            generatedAt: new Date().toISOString(),
            period: { startDate, endDate },
            summary: {
                totalAlerts,
                totalSensors,
                activeSensors,
                totalClients,
            },
            alertsBySeverity,
        };
    }

    private async generateSystemAlertsSummary(startDate: Date, endDate: Date, params: ReportParametersDto): Promise<any> {
        const query = this.alertsRepository
            .createQueryBuilder('alert')
            .where('alert.createdAt BETWEEN :startDate AND :endDate', { startDate, endDate });

        if (params.severities && params.severities.length > 0) {
            query.andWhere('alert.severity IN (:...severities)', { severities: params.severities });
        }

        if (params.statuses && params.statuses.length > 0) {
            query.andWhere('alert.currentState IN (:...statuses)', { statuses: params.statuses });
        }

        if (params.clientIds && params.clientIds.length > 0) {
            query.andWhere('alert.clientId IN (:...clientIds)', { clientIds: params.clientIds });
        }

        if (params.limit) {
            query.limit(params.limit);
        }

        const alerts = await query.orderBy('alert.createdAt', 'DESC').getMany();
        const totalCount = await query.getCount();

        const byStatus = await this.alertsRepository
            .createQueryBuilder('alert')
            .select('alert.currentState', 'status')
            .addSelect('COUNT(*)', 'count')
            .where('alert.createdAt BETWEEN :startDate AND :endDate', { startDate, endDate })
            .groupBy('alert.currentState')
            .getRawMany();

        return {
            reportTitle: 'Alerts Summary Report',
            generatedAt: new Date().toISOString(),
            period: { startDate, endDate },
            summary: {
                totalAlerts: totalCount,
                byStatus,
            },
            alerts: alerts.map(a => ({
                id: a.id,
                severity: a.severity,
                title: a.title,
                status: a.currentState,
                createdAt: a.createdAt,
                clientId: a.clientId,
            })),
        };
    }

    private async generateSystemSensorStatus(startDate: Date, endDate: Date, params: ReportParametersDto): Promise<any> {
        const query = this.sensorsRepository.createQueryBuilder('sensor');

        if (params.clientIds && params.clientIds.length > 0) {
            query.where('sensor.clientId IN (:...clientIds)', { clientIds: params.clientIds });
        }

        const sensors = await query.getMany();

        const activeSensors = sensors.filter(s => s.status === 'active').length;
        const healthySensors = sensors.filter(s => s.lastSeenAt && new Date(s.lastSeenAt) > new Date(Date.now() - 5 * 60 * 1000)).length;

        return {
            reportTitle: 'Sensor Status Report',
            generatedAt: new Date().toISOString(),
            period: { startDate, endDate },
            summary: {
                totalSensors: sensors.length,
                activeSensors,
                healthySensors,
                inactiveSensors: sensors.length - activeSensors,
            },
            sensors: sensors.map(s => ({
                id: s.id,
                hostname: s.hostname,
                type: s.sensorType,
                isActive: s.status === 'active',
                lastSeenAt: s.lastSeenAt,
                clientId: s.clientId,
            })),
        };
    }

    private async generateClientActivityData(startDate: Date, endDate: Date, params: ReportParametersDto): Promise<any> {
        let clients: Client[];

        if (params.clientIds && params.clientIds.length > 0) {
            clients = await this.clientsRepository.find({
                where: params.clientIds.map(id => ({ id }))
            });
        } else {
            clients = await this.clientsRepository.find();
        }

        const clientActivity = await Promise.all(clients.map(async (client) => {
            const alertCount = await this.alertsRepository.count({
                where: {
                    clientId: client.id,
                    createdAt: Between(startDate, endDate),
                }
            });

            const sensorCount = await this.sensorsRepository.count({
                where: { clientId: client.id }
            });

            return {
                clientId: client.id,
                clientName: client.name,
                alertCount,
                sensorCount,
            };
        }));

        return {
            reportTitle: 'Client Activity Report',
            generatedAt: new Date().toISOString(),
            period: { startDate, endDate },
            summary: {
                totalClients: clients.length,
            },
            clients: clientActivity,
        };
    }

    private async exportSystemReportToJSON(data: any, report: Report): Promise<string> {
        const fileName = `system_report_${report.id}_${Date.now()}.json`;
        const filePath = path.join(this.reportsDir, fileName);

        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');

        return filePath;
    }

    private async exportSystemReportToCSV(data: any, report: Report): Promise<string> {
        const fileName = `system_report_${report.id}_${Date.now()}.csv`;
        const filePath = path.join(this.reportsDir, fileName);

        let csvContent = '';

        // Generate CSV based on report type
        switch (report.type) {
            case ReportType.ALERTS_SUMMARY:
                csvContent = this.generateSystemAlertsCsv(data);
                break;
            case ReportType.SENSOR_STATUS:
                csvContent = this.generateSystemSensorsCsv(data);
                break;
            case ReportType.CLIENT_ACTIVITY:
                csvContent = this.generateSystemClientsCsv(data);
                break;
            default:
                // Generic CSV for other types
                csvContent = JSON.stringify(data);
        }

        fs.writeFileSync(filePath, csvContent, 'utf-8');

        return filePath;
    }

    private generateSystemAlertsCsv(data: any): string {
        const headers = ['ID', 'Severity', 'Title', 'Status', 'Created At', 'Client ID'];
        const rows = data.alerts.map(a => [
            a.id,
            a.severity,
            `"${a.title.replace(/"/g, '""')}"`,
            a.status,
            a.createdAt,
            a.clientId,
        ]);

        return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    }

    private generateSystemSensorsCsv(data: any): string {
        const headers = ['ID', 'Hostname', 'Type', 'Enabled', 'Last Seen', 'Client ID'];
        const rows = data.sensors.map(s => [
            s.id,
            `"${s.hostname}"`,
            s.type,
            s.isEnabled,
            s.lastSeenAt || 'Never',
            s.clientId,
        ]);

        return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    }

    private generateSystemClientsCsv(data: any): string {
        const headers = ['Client ID', 'Client Name', 'Alert Count', 'Sensor Count'];
        const rows = data.clients.map(c => [
            c.clientId,
            `"${c.clientName}"`,
            c.alertCount,
            c.sensorCount,
        ]);

        return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    }

    private async exportSystemReportToHTML(data: any, report: Report): Promise<string> {
        const fileName = `system_report_${report.id}_${Date.now()}.html`;
        const filePath = path.join(this.reportsDir, fileName);

        const html = `
<!DOCTYPE html>
<html>
<head>
    <title>${data.reportTitle}</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 20px; background: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; background: white; padding: 30px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        h1 { color: #333; border-bottom: 3px solid #4CAF50; padding-bottom: 10px; }
        .meta { color: #666; margin: 15px 0; }
        table { border-collapse: collapse; width: 100%; margin-top: 20px; }
        th, td { border: 1px solid #ddd; padding: 12px; text-align: left; }
        th { background-color: #4CAF50; color: white; font-weight: bold; }
        tr:nth-child(even) { background-color: #f9f9f9; }
        .summary { background-color: #e8f5e9; padding: 20px; border-radius: 5px; margin: 20px 0; }
        .summary h2 { margin-top: 0; color: #2e7d32; }
    </style>
</head>
<body>
    <div class="container">
        <h1>${data.reportTitle}</h1>
        <p class="meta">Generated: ${data.generatedAt}</p>
        <div class="summary">
            <h2>Summary</h2>
            <pre>${JSON.stringify(data.summary, null, 2)}</pre>
        </div>
        <h2>Details</h2>
        <pre>${JSON.stringify(data, null, 2)}</pre>
    </div>
</body>
</html>
        `;

        fs.writeFileSync(filePath, html, 'utf-8');

        return filePath;
    }

    private async exportSystemReportToPDF(data: any, report: Report): Promise<string> {
        // For now, export as text with PDF extension
        // In production, use pdfkit or puppeteer
        const fileName = `system_report_${report.id}_${Date.now()}.pdf`;
        const filePath = path.join(this.reportsDir, fileName);

        const content = `${data.reportTitle}\n\nGenerated: ${data.generatedAt}\n\n${JSON.stringify(data, null, 2)}`;
        fs.writeFileSync(filePath, content, 'utf-8');

        this.logger.warn('PDF export is using placeholder implementation. Install pdfkit for full PDF support.');

        return filePath;
    }

    async getSecuritySummary(clientId: string, fromDate?: Date, toDate?: Date) {
        const startDate = fromDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const endDate = toDate || new Date();

        const severityCounts = await this.alertsRepository
            .createQueryBuilder('alert')
            .select('alert.severity', 'severity')
            .addSelect('COUNT(*)', 'count')
            .where('alert.clientId = :clientId', { clientId })
            .andWhere('alert.createdAt BETWEEN :startDate AND :endDate', { startDate, endDate })
            .groupBy('alert.severity')
            .getRawMany();

        const categoryCounts = await this.alertsRepository
            .createQueryBuilder('alert')
            .select('alert.title', 'category')
            .addSelect('COUNT(*)', 'count')
            .where('alert.clientId = :clientId', { clientId })
            .andWhere('alert.createdAt BETWEEN :startDate AND :endDate', { startDate, endDate })
            .groupBy('alert.title')
            .orderBy('count', 'DESC')
            .getRawMany();

        const sensors = await this.sensorsRepository.find({ where: { clientId } });
        const sensorStats = {
            total: sensors.length,
            active: sensors.filter((s) => s.status === 'active').length,
            inactive: sensors.filter((s) => s.status === 'inactive').length,
            warning: sensors.filter((s) => s.status === 'warning').length,
            maintenance: sensors.filter((s) => s.status === 'maintenance').length,
        };

        return {
            period: {
                start: startDate.toISOString(),
                end: endDate.toISOString(),
            },
            severityCounts: severityCounts.reduce((acc, curr) => {
                acc[curr.severity] = parseInt(curr.count, 10);
                return acc;
            }, { critical: 0, high: 0, medium: 0, low: 0 }),
            categoryCounts: categoryCounts.map(c => ({
                category: c.category,
                count: parseInt(c.count, 10)
            })),
            topRules: categoryCounts.slice(0, 10).map(c => ({
                category: c.category,
                count: parseInt(c.count, 10)
            })),
            sensorStats,
        };
    }

    async getPostureCompliance(clientId: string) {
        const sensors = await this.sensorsRepository.find({
            where: { clientId },
            relations: ['metadata']
        });

        return sensors.map(sensor => {
            const meta = sensor.metadata?.metadata || {};
            const posture = meta.posture || {};
            const osInfo = meta.os_info || sensor.softwareVersion || 'Windows Unknown';

            let passedChecks = 0;
            const totalChecks = 3;
            if (posture.firewall_enabled) passedChecks++;
            if (posture.defender_enabled) passedChecks++;
            if (posture.bitlocker_enabled) passedChecks++;
            const score = Math.round((passedChecks / totalChecks) * 100);

            return {
                sensorId: Number(sensor.id),
                hostname: sensor.hostname,
                status: sensor.status,
                osInfo,
                firewall: posture.firewall_enabled ? 'ON' : 'OFF',
                defender: posture.defender_enabled ? 'ON' : 'OFF',
                bitlocker: posture.bitlocker_enabled ? 'ON' : 'OFF',
                complianceScore: score,
            };
        });
    }

    async getAuditTrail(clientId: string) {
        const sensors = await this.sensorsRepository.find({ where: { clientId } });
        const sensorIds = sensors.map(s => s.serialNumber);

        if (sensorIds.length === 0) {
            return [];
        }

        return await this.alertsRepository.manager.query(
            `SELECT id, sensor_id as "sensorId", event_type as "eventType", event_data as "eventData", occurred_at as "occurredAt"
             FROM sensor_audit_logs 
             WHERE sensor_id = ANY($1) 
             ORDER BY occurred_at DESC`,
            [sensorIds]
        );
    }

    async getIncidentReport(clientId: string, alertId: number) {
        const alert = await this.alertsRepository.findOne({
            where: { id: alertId, clientId }
        });

        if (!alert) {
            throw new NotFoundException(`Alert with ID ${alertId} not found`);
        }

        const detectedAt = alert.detectedAt || alert.createdAt;
        const timeBefore = new Date(detectedAt.getTime() - 5 * 60 * 1000);
        const timeAfter = new Date(detectedAt.getTime() + 5 * 60 * 1000);

        const telemetryTimeline = await this.alertsRepository.manager.query(
            `SELECT id, event_type as "eventType", payload, event_timestamp as "eventTimestamp"
             FROM telemetry_events 
             WHERE sensor_id = $1 
               AND event_timestamp BETWEEN $2 AND $3 
             ORDER BY event_timestamp ASC`,
            [Number(alert.sensorId), timeBefore, timeAfter]
        );

        return {
            alert,
            telemetryTimeline,
        };
    }
}
