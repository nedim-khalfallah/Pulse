'use client';

import { useEffect, useState } from 'react';
import { Activity, BrainCircuit } from 'lucide-react';
import { mlService, alertsService } from '@/lib/api-services';

export default function AnomaliesWidget() {
    const [score, setScore] = useState<number | null>(null);
    const [topClass, setTopClass] = useState<string>('');
    const [sourceStats, setSourceStats] = useState({ rule: 0, ml: 0, hybrid: 0, total: 0 });
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        async function load() {
            try {
                const [distribution, severity, sources] = await Promise.all([
                    mlService.getMlClassDistribution(),
                    alertsService.getSeverityCounts(),
                    mlService.getDetectionSourceStats(),
                ]);

                const mlTotal = Object.values(distribution).reduce((a, b) => a + b, 0);
                const alertTotal = (severity.low || 0) + (severity.medium || 0) + (severity.high || 0) + (severity.critical || 0);
                const computed = alertTotal > 0 ? Math.min(100, Math.round((mlTotal / alertTotal) * 100)) : 0;

                const topEntry = Object.entries(distribution).sort(([, a], [, b]) => b - a)[0];

                setScore(computed);
                setTopClass(topEntry ? topEntry[0] : '');
                setSourceStats(sources);
            } catch {
                setScore(0);
            } finally {
                setLoading(false);
            }
        }
        load();
        const id = setInterval(load, 30_000);
        return () => clearInterval(id);
    }, []);

    const isHigh = (score ?? 0) > 50;
    const colour = isHigh ? 'var(--status-warning)' : 'var(--status-success)';
    const circumference = 339.292;
    const offset = score !== null ? circumference * (1 - score / 100) : circumference;

    return (
        <div style={{ height: '100%', padding: '1rem', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
            {loading ? (
                <div style={{ color: 'var(--text-tertiary)', fontSize: '0.85rem', animation: 'pulse 1.5s infinite' }}>Loading…</div>
            ) : (
                <>
                    <div style={{ position: 'relative', width: '120px', height: '120px', marginBottom: '0.75rem' }}>
                        <svg width="120" height="120" viewBox="0 0 120 120">
                            <circle cx="60" cy="60" r="54" fill="none" stroke="var(--bg-tertiary)" strokeWidth="12" />
                            <circle
                                cx="60" cy="60" r="54"
                                fill="none"
                                stroke={colour}
                                strokeWidth="12"
                                strokeDasharray={circumference}
                                strokeDashoffset={offset}
                                transform="rotate(-90 60 60)"
                                style={{ transition: 'stroke-dashoffset 1s ease-out' }}
                            />
                        </svg>
                        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                            <span style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text-primary)' }}>{score}</span>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>SCORE</span>
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                        <Activity size={14} color={colour} />
                        <span style={{ fontWeight: 600, color: colour, fontSize: '0.85rem' }}>
                            {isHigh ? 'Elevated ML Activity' : 'Normal Behaviour'}
                        </span>
                    </div>

                    {topClass && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginBottom: '0.4rem' }}>
                            <BrainCircuit size={12} color="var(--text-tertiary)" />
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Top: <strong>{topClass}</strong></span>
                        </div>
                    )}

                    <div style={{ display: 'flex', gap: '0.75rem', fontSize: '0.65rem', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>
                        <span>Rule: {sourceStats.rule}</span>
                        <span>ML: {sourceStats.ml}</span>
                        <span>Hybrid: {sourceStats.hybrid}</span>
                    </div>
                </>
            )}
        </div>
    );
}
