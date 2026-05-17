'use client';

import { useEffect, useState } from 'react';
import { Shield, BrainCircuit } from 'lucide-react';
import { ResponsiveContainer, RadialBarChart, RadialBar, PolarAngleAxis } from 'recharts';
import { alertsService, mlService } from '@/lib/api-services';
import styles from '@/app/page.module.css';

function computeScore(
    critical: number, high: number, medium: number, low: number,
    mlCount: number, hybridCount: number, total: number
): number {
    if (total === 0) return 100;
    // Base deduction from severity (ML-detected and hybrid alerts carry extra weight)
    const mlWeight = total > 0 ? (mlCount + hybridCount) / total : 0;
    const mlPenalty = mlWeight * 15; // up to -15 for all-ML environment
    const severityPenalty = Math.min(60,
        (critical * 8) + (high * 4) + (medium * 2) + (low * 0.5)
    );
    return Math.max(0, Math.round(100 - severityPenalty - mlPenalty));
}

function scoreLabel(s: number): { text: string; color: string } {
    if (s >= 80) return { text: 'Good',     color: '#10B981' };
    if (s >= 60) return { text: 'Fair',     color: '#F59E0B' };
    if (s >= 40) return { text: 'At Risk',  color: '#F97316' };
    return          { text: 'Critical', color: '#EF4444' };
}

export default function SecurityScoreWidget() {
    const [score, setScore] = useState<number | null>(null);
    const [mlPct, setMlPct] = useState(0);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        async function load() {
            try {
                const [severity, sources] = await Promise.all([
                    alertsService.getSeverityCounts(),
                    mlService.getDetectionSourceStats(),
                ]);
                const total = severity.low + severity.medium + severity.high + severity.critical;
                const s = computeScore(
                    severity.critical, severity.high, severity.medium, severity.low,
                    sources.ml, sources.hybrid, sources.total
                );
                setScore(s);
                setMlPct(sources.total > 0
                    ? Math.round(((sources.ml + sources.hybrid) / sources.total) * 100)
                    : 0);
            } catch { setScore(100); }
            finally { setLoading(false); }
        }
        load();
        const id = setInterval(load, 30_000);
        return () => clearInterval(id);
    }, []);

    const { text, color } = scoreLabel(score ?? 100);
    const data = [{ name: 'score', value: score ?? 0, fill: color }];

    return (
        <div className={styles.coolCard} style={{ alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
            <h3 className={styles.coolCardTitle} style={{ position: 'absolute', top: '1rem', left: '1rem', fontSize: '0.8rem' }}>
                Security Score
            </h3>
            {mlPct > 0 && (
                <div style={{ position: 'absolute', top: '1rem', right: '1rem', display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.65rem', color: '#67C090' }}>
                    <BrainCircuit size={11} /> {mlPct}% ML
                </div>
            )}
            <div style={{ position: 'relative', width: '180px', height: '180px' }}>
                {loading ? (
                    <div style={{ inset: 0, position: 'absolute', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tertiary)', fontSize: '0.8rem' }}>…</div>
                ) : (
                    <>
                        <ResponsiveContainer width="100%" height="100%">
                            <RadialBarChart innerRadius="80%" outerRadius="100%" barSize={10} data={data} startAngle={90} endAngle={-270}>
                                <PolarAngleAxis type="number" domain={[0, 100]} angleAxisId={0} tick={false} />
                                <RadialBar background dataKey="value" cornerRadius={10} />
                            </RadialBarChart>
                        </ResponsiveContainer>
                        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                            <Shield size={26} style={{ color, marginBottom: '0.3rem' }} />
                            <span style={{ fontFamily: 'var(--font-display)', fontSize: '2.8rem', fontWeight: 400, color: 'var(--text-primary)', lineHeight: 1 }}>{score}</span>
                            <span style={{ fontFamily: 'var(--font-sans)', fontSize: '0.65rem', color, textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 }}>{text}</span>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
