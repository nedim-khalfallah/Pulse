'use client';

import { Shield, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { useState, useEffect } from 'react';

export default function ActiveThreatsWidget() {
    const [stats, setStats] = useState({ active: 0, critical: 0, high: 0, medium: 0 });
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function fetchData() {
            try {
                const { metricsService } = await import('@/lib/api-services');
                const metrics = await metricsService.getDashboardMetrics();
                setStats({
                    active: metrics.totalAlerts24h, // Simplification: using 24h alerts as proxy for "active threats"
                    critical: metrics.criticalAlerts,
                    high: metrics.highAlerts,
                    medium: metrics.mediumAlerts
                });
            } catch (error) {
                console.error('Failed to fetch active threats:', error);
            } finally {
                setIsLoading(false);
            }
        }
        fetchData();
    }, []);

    // Calculate percentages
    const total = stats.critical + stats.high + stats.medium || 1; // Avoid divide by zero

    // Determine trend (still mock for now as backend doesn't give historical data yet)
    const trend: 'up' | 'down' | 'flat' = 'up';
    const trendValue = 12;

    return (
        <div style={{ height: '100%', padding: '0.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Main Counter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{
                    width: '48px', height: '48px',
                    borderRadius: '12px',
                    background: 'rgba(239, 68, 68, 0.1)',
                    color: 'var(--status-critical)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}>
                    <Shield size={24} />
                </div>
                <div>
                    <div style={{ fontSize: '2rem', fontWeight: 700, lineHeight: 1 }}>
                        {isLoading ? '...' : stats.active}
                    </div>
                    <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                        Active Threats
                    </div>
                </div>

                {/* Trend Badge */}
                <div style={{
                    marginLeft: 'auto',
                    padding: '4px 8px',
                    borderRadius: '20px',
                    background: 'var(--bg-tertiary)',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    display: 'flex', alignItems: 'center', gap: '4px',
                    color: 'var(--status-critical)'
                }}>
                    {trend === 'up' ? <TrendingUp size={14} /> : trend === 'down' ? <TrendingDown size={14} /> : <Minus size={14} />}
                    {trendValue}% vs last hr
                </div>
            </div>

            {/* Severity Bars */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {[
                    { label: 'Critical', count: stats.critical, color: 'var(--status-critical)', pct: `${(stats.critical / total) * 100}%` },
                    { label: 'High', count: stats.high, color: 'var(--status-warning)', pct: `${(stats.high / total) * 100}%` },
                    { label: 'Medium', count: stats.medium, color: '#3b82f6', pct: `${(stats.medium / total) * 100}%` }
                ].map((sev, i) => (
                    <div key={i}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '4px' }}>
                            <span style={{ color: 'var(--text-secondary)' }}>{sev.label}</span>
                            <span style={{ fontWeight: 600 }}>{isLoading ? '-' : sev.count}</span>
                        </div>
                        <div style={{ width: '100%', height: '6px', background: 'var(--bg-tertiary)', borderRadius: '3px', overflow: 'hidden' }}>
                            <div style={{ width: sev.pct, height: '100%', background: sev.color, transition: 'width 0.5s ease' }} />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
