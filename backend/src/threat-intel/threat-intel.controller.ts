import { Controller, Get, Post, Res, Query, BadRequestException, UseGuards, Logger } from '@nestjs/common';
import * as express from 'express';
import * as crypto from 'crypto';
import { ApiTags, ApiOperation, ApiHeader, ApiBearerAuth } from '@nestjs/swagger';
import { ThreatIntelService } from './threat-intel.service';
import { ApiKeyGuard } from '../auth/guards/api-key.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';

@ApiTags('threat-intel')
@Controller('threat-intel')
export class ThreatIntelController {
  private readonly logger = new Logger(ThreatIntelController.name);

  constructor(private readonly threatIntelService: ThreatIntelService) {}

  @Get('delta-cache')
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'X-API-Key', required: true, description: 'Client API key for sensor authentication' })
  @ApiOperation({ summary: 'Download the compiled threat-intel binary delta-cache (Bloom Filter)' })
  async downloadDeltaCache(@Res() res: express.Response) {
    const buffer = this.threatIntelService.getDeltaCache();
    
    const hmacSecret = process.env.THREAT_INTEL_HMAC_SECRET || 'VetraGuardSharedThreatIntelHMACSecret2026';
    const hmac = crypto.createHmac('sha256', hmacSecret).update(buffer).digest('hex');
    
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="delta-cache.bin"',
      'Content-Length': buffer.length.toString(),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Filter-HMAC': hmac,
    });

    res.send(buffer);
  }

  @Get('stats')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @ApiBearerAuth()
  @RequirePermissions('telemetry.read')
  @ApiOperation({ summary: 'Get current threat-intel sync statistics' })
  getStats() {
    return this.threatIntelService.getStats();
  }

  @Get('check')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Check if an indicator (IP/domain) matches the current Bloom filter' })
  checkIndicator(@Query('indicator') indicator: string) {
    if (!indicator) {
      throw new BadRequestException('Indicator query parameter is required');
    }
    const isBlocked = this.threatIntelService.checkIndicator(indicator);
    return { indicator, isBlocked };
  }

  @Post('sync')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @ApiBearerAuth()
  @RequirePermissions('telemetry.write')
  @ApiOperation({ summary: 'Manually trigger a sync of threat-intel feeds' })
  async manualSync() {
    // Run async in background so we don't block the request
    this.threatIntelService.syncFeeds().catch((err) => {
      this.logger.error(`Manual threat-intel sync failed: ${err.message}`);
    });
    return { message: 'Threat-intel sync triggered in the background' };
  }
}
