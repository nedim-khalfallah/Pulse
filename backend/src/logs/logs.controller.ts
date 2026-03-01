import { Controller, Get, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { LogsService } from './logs.service';

@ApiTags('logs')
@Controller('logs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LogsController {
    constructor(private readonly logsService: LogsService) { }

    @Get('system')
    @RequirePermissions('logs.read')
    @ApiOperation({ summary: 'Get system logs for authenticated user\'s client' })
    @ApiQuery({ name: 'level', required: false })
    @ApiQuery({ name: 'component', required: false })
    @ApiQuery({ name: 'limit', required: false })
    @ApiQuery({ name: 'offset', required: false })
    async getSystemLogs(
        @Request() req,
        @Query('level') level?: string,
        @Query('component') component?: string,
        @Query('limit') limit?: string,
        @Query('offset') offset?: string,
    ) {
        const clientId = req.user.clientId;

        return this.logsService.getSystemLogs({
            clientId,
            level,
            component,
            limit: limit ? +limit : undefined,
            offset: offset ? +offset : undefined,
        });
    }

    @Get('audit')
    @RequirePermissions('logs.read')
    @ApiOperation({ summary: 'Get audit logs for authenticated user\'s client' })
    @ApiQuery({ name: 'action', required: false })
    @ApiQuery({ name: 'userId', required: false })
    @ApiQuery({ name: 'limit', required: false })
    @ApiQuery({ name: 'offset', required: false })
    async getAuditLogs(
        @Request() req,
        @Query('action') action?: string,
        @Query('userId') userId?: string,
        @Query('limit') limit?: string,
        @Query('offset') offset?: string,
    ) {
        const clientId = req.user.clientId;

        return this.logsService.getAuditLogs({
            clientId,
            action,
            userId: userId ? +userId : undefined,
            limit: limit ? +limit : undefined,
            offset: offset ? +offset : undefined,
        });
    }
}

