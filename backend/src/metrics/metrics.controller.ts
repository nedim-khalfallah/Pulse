import { Controller, Get, Query, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { ruleMetricsTracker } from './rule-metrics.tracker';

@ApiTags('metrics')
@Controller('metrics')
export class MetricsController {

    @Get('rules')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Get rule performance metrics',
        description: 'Retrieve performance statistics for detection rules including execution times, match counts, and match rates.'
    })
    @ApiQuery({
        name: 'limit',
        required: false,
        type: Number,
        description: 'Maximum number of rules to return (default: unlimited)',
    })
    @ApiResponse({
        status: 200,
        description: 'Rule metrics retrieved successfully',
        schema: {
            example: {
                summary: {
                    totalRules: 15,
                    totalExecutions: 1543,
                    totalMatches: 42,
                    averageMatchRate: 2.72,
                    averageExecutionTime: 1.23
                },
                rules: [
                    {
                        ruleId: 'rule-001',
                        ruleName: 'SQL Injection Detection',
                        matchCount: 15,
                        executionCount: 234,
                        averageExecutionTime: 1.45,
                        matchRate: 6.41,
                        lastExecuted: '2026-02-08T19:55:00Z',
                        lastMatched: '2026-02-08T19:54:30Z'
                    }
                ]
            }
        }
    })
    getRuleMetrics(@Query('limit') limit?: number) {
        const allMetrics = limit
            ? ruleMetricsTracker.getAllMetrics().slice(0, parseInt(String(limit)))
            : ruleMetricsTracker.getAllMetrics();

        return {
            summary: ruleMetricsTracker.getSummary(),
            rules: allMetrics,
        };
    }

    @Get('rules/top')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Get top performing rules',
        description: 'Get rules with the highest match counts.'
    })
    @ApiQuery({
        name: 'limit',
        required: false,
        type: Number,
        description: 'Number of top rules to return (default: 10)',
    })
    @ApiResponse({
        status: 200,
        description: 'Top rules retrieved successfully'
    })
    getTopRules(@Query('limit') limit?: number) {
        const topLimit = limit ? parseInt(String(limit)) : 10;
        return {
            rules: ruleMetricsTracker.getTopRules(topLimit),
        };
    }

    @Get('rules/slowest')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Get slowest rules',
        description: 'Get rules with the highest average execution times.'
    })
    @ApiQuery({
        name: 'limit',
        required: false,
        type: Number,
        description: 'Number of slowest rules to return (default: 10)',
    })
    @ApiResponse({
        status: 200,
        description: 'Slowest rules retrieved successfully'
    })
    getSlowestRules(@Query('limit') limit?: number) {
        const topLimit = limit ? parseInt(String(limit)) : 10;
        return {
            rules: ruleMetricsTracker.getSlowestRules(topLimit),
        };
    }

    @Get('rules/summary')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Get metrics summary',
        description: 'Get aggregate statistics across all detection rules.'
    })
    @ApiResponse({
        status: 200,
        description: 'Summary retrieved successfully',
        schema: {
            example: {
                totalRules: 15,
                totalExecutions: 1543,
                totalMatches: 42,
                averageMatchRate: 2.72,
                averageExecutionTime: 1.23
            }
        }
    })
    getMetricsSummary() {
        return ruleMetricsTracker.getSummary();
    }
}
