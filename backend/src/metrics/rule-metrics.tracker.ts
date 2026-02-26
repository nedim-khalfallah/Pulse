/**
 * Rule Performance Metrics Tracker
 * Tracks detection rule execution performance and statistics
 */

export interface RuleMetrics {
    ruleId: string;
    ruleName: string;
    matchCount: number;
    executionCount: number;
    totalExecutionTime: number; // milliseconds
    averageExecutionTime: number; // milliseconds
    lastExecuted: Date | null;
    lastMatched: Date | null;
}

export interface RulePerformanceStats {
    ruleId: string;
    ruleName: string;
    matchCount: number;
    executionCount: number;
    averageExecutionTime: number;
    matchRate: number; // percentage
    lastExecuted: Date | null;
    lastMatched: Date | null;
}

export class RuleMetricsTracker {
    private metrics: Map<string, RuleMetrics> = new Map();

    /**
     * Record a rule execution
     */
    recordExecution(ruleId: string, ruleName: string, executionTime: number, matched: boolean): void {
        let metric = this.metrics.get(ruleId);

        if (!metric) {
            metric = {
                ruleId,
                ruleName,
                matchCount: 0,
                executionCount: 0,
                totalExecutionTime: 0,
                averageExecutionTime: 0,
                lastExecuted: null,
                lastMatched: null,
            };
            this.metrics.set(ruleId, metric);
        }

        // Update metrics
        metric.executionCount++;
        metric.totalExecutionTime += executionTime;
        metric.averageExecutionTime = metric.totalExecutionTime / metric.executionCount;
        metric.lastExecuted = new Date();

        if (matched) {
            metric.matchCount++;
            metric.lastMatched = new Date();
        }
    }

    /**
     * Get metrics for a specific rule
     */
    getRuleMetrics(ruleId: string): RulePerformanceStats | null {
        const metric = this.metrics.get(ruleId);
        if (!metric) return null;

        return {
            ruleId: metric.ruleId,
            ruleName: metric.ruleName,
            matchCount: metric.matchCount,
            executionCount: metric.executionCount,
            averageExecutionTime: Math.round(metric.averageExecutionTime * 100) / 100,
            matchRate: metric.executionCount > 0
                ? Math.round((metric.matchCount / metric.executionCount) * 10000) / 100
                : 0,
            lastExecuted: metric.lastExecuted,
            lastMatched: metric.lastMatched,
        };
    }

    /**
     * Get all rule metrics
     */
    getAllMetrics(): RulePerformanceStats[] {
        const stats: RulePerformanceStats[] = [];

        for (const [ruleId, metric] of this.metrics) {
            stats.push({
                ruleId: metric.ruleId,
                ruleName: metric.ruleName,
                matchCount: metric.matchCount,
                executionCount: metric.executionCount,
                averageExecutionTime: Math.round(metric.averageExecutionTime * 100) / 100,
                matchRate: metric.executionCount > 0
                    ? Math.round((metric.matchCount / metric.executionCount) * 10000) / 100
                    : 0,
                lastExecuted: metric.lastExecuted,
                lastMatched: metric.lastMatched,
            });
        }

        return stats.sort((a, b) => b.matchCount - a.matchCount);
    }

    /**
     * Get top performing rules by match count
     */
    getTopRules(limit: number = 10): RulePerformanceStats[] {
        return this.getAllMetrics().slice(0, limit);
    }

    /**
     * Get slowest rules by average execution time
     */
    getSlowestRules(limit: number = 10): RulePerformanceStats[] {
        return this.getAllMetrics()
            .sort((a, b) => b.averageExecutionTime - a.averageExecutionTime)
            .slice(0, limit);
    }

    /**
     * Reset metrics for a specific rule
     */
    resetRuleMetrics(ruleId: string): void {
        this.metrics.delete(ruleId);
    }

    /**
     * Reset all metrics
     */
    resetAllMetrics(): void {
        this.metrics.clear();
    }

    /**
     * Get summary statistics
     */
    getSummary() {
        const allMetrics = this.getAllMetrics();

        if (allMetrics.length === 0) {
            return {
                totalRules: 0,
                totalExecutions: 0,
                totalMatches: 0,
                averageMatchRate: 0,
                averageExecutionTime: 0,
            };
        }

        const totalExecutions = allMetrics.reduce((sum, m) => sum + m.executionCount, 0);
        const totalMatches = allMetrics.reduce((sum, m) => sum + m.matchCount, 0);
        const averageExecutionTime = allMetrics.reduce((sum, m) => sum + m.averageExecutionTime, 0) / allMetrics.length;

        return {
            totalRules: allMetrics.length,
            totalExecutions,
            totalMatches,
            averageMatchRate: totalExecutions > 0
                ? Math.round((totalMatches / totalExecutions) * 10000) / 100
                : 0,
            averageExecutionTime: Math.round(averageExecutionTime * 100) / 100,
        };
    }
}

// Global instance
export const ruleMetricsTracker = new RuleMetricsTracker();
