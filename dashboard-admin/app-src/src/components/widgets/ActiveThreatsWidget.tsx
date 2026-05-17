'use client';

import { useEffect, useState } from 'react';
import { Shield, BrainCircuit, AlertTriangle } from 'lucide-react';
import { metricsService, mlService } from '@/lib/api-services';

interface Alert {
    id: number;
    title: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
    detectionSource?: string;
    mlClass?: string;
    mlConfidence?: number;
    detectedAt?: string;
}

const SEVERITY_CONFIG = {
    critical: { color: '#EF4444', bg: 'rgba(239,68,68,0.12)' },
    high:     { color: '#F59E0B', bg: 'rgba(245,158,11,0.12)' },
    medium:   { color: '#3B82F6', bg: 'rgba(59,130,246,0.12)' },
    low:      { color: '#10B981', bg: 'rgba(16,185,129,0.12)' },
};

const SOURCE_BADGE: Record<string, { label: string; color: string; bg: string }> = {
    rule:   { label: 'RULE',   color: '#6366F1', bg: 'rgba(99,102,241,0.15)' },
    ml:     { label: 'ML',     color: '#EC4899', bg: 'rgba(236,72,153,0.15)' },
    hybrid: { label: 'HYBRID', color: '#14B8A6', bg: 'rgba(20,184,166,0.15)' },
};

export default function ActiveThreatsWidget() {
    const [stats, setStats] = useState({ active: 0, critical: 0, high: 0, medium: 0 });
    const [sourceSplit, setSourceSplit] = useState({ rule: 0, ml: 0, hybrid: 0, total: 0 });
    const [topClass, setTopClass] = useState('');
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function load() {
            try {
                const [metrics, sourceStats, mlDist] = await Promise.all([
                    metricsService.getDashboardMetrics(),
                    mlService.getDetectionSourceStats(),
                    mlService.getMlClassDistribution(),
                ]);
                setStats({
                    active:   metrics.totalAlerts24h,
                    critical: metrics.criticalAlerts,
                    high:     metrics.highAlerts,
                    medium:   metrics.mediumAlerts,
                });
                setSourceSplit(sourceStats);
                const top = Object.entries(mlDist).sort(([, a], [, b]) => b - a)[0];
                setTopClass(top ? top[0] : '');
            } catch (e) {
                console.error('ActiveThreats load error', e);
            } finally {
                setIsLoading(false);
            }
        }
        load();
        const id = setInterval(load, 30_000);
        return () => clearInterval(id);
    }, []);

    const total = stats.critical + stats.high + stats.medium || 1;
    const mlPct = sourceSplit.total > 0 ? Math.round(((sourceSplit.ml + sourceSplit.hybrid) / sourceSplit.total) * 100) : 0;

    return (
        <div style={{ height: '100%', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>

            {/* Header counter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'rgba(239,68,68,0.1)', color: 'var(--status-critical)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Shield size={22} />
                </div>
                <div>
                    <div style={{ fontSize: '1.8rem', fontWeight: 700, lineHeight: 1, color: 'var(--text-primary)' }}>
                        {isLoading ? '…' : stats.active}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Active Threats</div>
                </div>

                {/* ML percentage pill */}
                {!isLoading && mlPct > 0 && (
                    <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.3rem', padding: '3px 8px', borderRadius: '20px', background: 'rgba(236,72,153,0.12)', fontSize: '0.7rem', fontWeight: 600, color: '#EC4899' }}>
                        <BrainCircuit size={12} />
                        {mlPct}% ML
                    </div>
                )}
            </div>

            {/* Severity bars */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {([
                    { label: 'Critical', value: stats.critical, key: 'critical' },
                    { label: 'High',     value: stats.high,     key: 'high' },
                    { label: 'Medium',   value: stats.medium,   key: 'medium' },
                ] as const).map(({ label, value, key }) => {
                    const cfg = SEVERITY_CONFIG[key];
                    return (
                        <div key={key}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', marginBottom: '3px' }}>
                                <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
                                <span style={{ fontWeight: 600, color: cfg.color }}>{isLoading ? '–' : value}</span>
                            </div>
                            <div style={{ width: '100%', height: '5px', background: 'var(--bg-tertiary)', borderRadius: '3px', overflow: 'hidden' }}>
                                <div style={{ width: `${(value / total) * 100}%`, height: '100%', background: cfg.color, transition: 'width 0.6s ease', borderRadius: '3px' }} />
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Detection source split */}
            {!isLoading && sourceSplit.total > 0 && (
                <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.5rem' }}>
                    <div style={{ fontSize: '0.65rem', color: 'var(--text-tertiary)', marginBottom: '0.35rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Detection Source</div>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {(['rule', 'ml', 'hybrid'] as const).map(src => {
                            const val = sourceSplit[src];
                            if (!val) return null;
                            const cfg = SOURCE_BADGE[src];
                            return (
                                <span key={src} style={{ padding: '2px 7px', borderRadius: '12px', fontSize: '0.65rem', fontWeight: 700, color: cfg.color, background: cfg.bg }}>
                                    {cfg.label} {val}
                                </span>
                            );
                        })}
                    </div>
                    {topClass && (
                        <div style={{ marginTop: '0.35rem', fontSize: '0.68rem', color: 'var(--text-tertiary)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <AlertTriangle size={10} />
                            Top ML class: <strong style={{ color: 'var(--text-secondary)' }}>{topClass}</strong>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
