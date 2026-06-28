import { Controller, Get, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { HealthService } from './health.service';

@ApiTags('Health')
@Controller('health')
@SkipThrottle()
export class HealthController {
    private readonly startTime = new Date();

    constructor(
        private readonly healthService: HealthService,
        @InjectDataSource() private dataSource: DataSource,
    ) {}

    @Get()
    @ApiOperation({ summary: 'Basic health check' })
    getHealth() {
        return {
            status: 'ok',
            timestamp: new Date().toISOString(),
            uptime: Math.floor((Date.now() - this.startTime.getTime()) / 1000),
        };
    }

    @Get('detailed')
    @ApiOperation({ summary: 'Detailed system health status' })
    async getDetailedHealth() {
        const uptime = Math.floor((Date.now() - this.startTime.getTime()) / 1000);

        // Check database connection
        let dbStatus = 'connected';
        let dbLatency = 0;
        try {
            const start = Date.now();
            await this.dataSource.query('SELECT 1');
            dbLatency = Date.now() - start;
        } catch (error) {
            dbStatus = 'disconnected';
        }

        // Get basic counts
        let alertsCount = 0;
        let sensorsCount = 0;
        let activeSensorsCount = 0;

        try {
            const alertsResult = await this.dataSource.query('SELECT COUNT(*) as count FROM alerts');
            alertsCount = parseInt(alertsResult[0]?.count || '0');

            const sensorsResult = await this.dataSource.query('SELECT COUNT(*) as count FROM sensors');
            sensorsCount = parseInt(sensorsResult[0]?.count || '0');

            const activeSensorsResult = await this.dataSource.query(
                "SELECT COUNT(*) as count FROM sensors WHERE status = 'active'"
            );
            activeSensorsCount = parseInt(activeSensorsResult[0]?.count || '0');
        } catch (error) {
            // Counts will remain 0 on error
        }

        return {
            status: dbStatus === 'connected' ? 'healthy' : 'degraded',
            timestamp: new Date().toISOString(),
            uptime: {
                seconds: uptime,
                formatted: this.formatUptime(uptime),
            },
            services: {
                api: {
                    status: 'running',
                    version: process.env.npm_package_version || '1.0.0',
                },
                database: {
                    status: dbStatus,
                    latency: `${dbLatency}ms`,
                    type: 'PostgreSQL',
                },
            },
            metrics: {
                alerts: {
                    total: alertsCount,
                },
                sensors: {
                    total: sensorsCount,
                    active: activeSensorsCount,
                    offline: sensorsCount - activeSensorsCount,
                },
            },
            system: {
                nodeVersion: process.version,
                platform: process.platform,
                memory: {
                    used: `${Math.round(process.memoryUsage().heapUsed / 1024 / 1024)}MB`,
                    total: `${Math.round(process.memoryUsage().heapTotal / 1024 / 1024)}MB`,
                },
            },
        };
    }

    @Get('score')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('analyst', 'admin', 'super_admin')
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Get security health score and pillar details' })
    async getHealthScore(@Request() req: any) {
        const clientId = req.user.clientId;
        // Fall back to client 1 (MediteraSec Demo / System default) if client context is not defined (e.g., superadmin)
        const targetClientId = clientId ? parseInt(clientId, 10) : 1;
        return this.healthService.getHealthScore(targetClientId);
    }

    private formatUptime(seconds: number): string {
        const days = Math.floor(seconds / 86400);
        const hours = Math.floor((seconds % 86400) / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;

        const parts: string[] = [];
        if (days > 0) parts.push(`${days}d`);
        if (hours > 0) parts.push(`${hours}h`);
        if (minutes > 0) parts.push(`${minutes}m`);
        if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);

        return parts.join(' ');
    }
}
