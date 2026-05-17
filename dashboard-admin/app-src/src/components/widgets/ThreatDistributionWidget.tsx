// @ts-nocheck
'use client';

import { useEffect, useState } from 'react';
import { Shield, BrainCircuit } from 'lucide-react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { alertsService, mlService } from '@/lib/api-services';
import styles from '@/app/page.module.css';

const SEVERITY_COLOURS: Record<string, string> = {
    Critical: '#EF4444',
    High: '#F59E0B',
    Medium: '#EAB308',
    Low: '#10B981',
};

const ML_CLASS_COLOURS = [
    '#67C090', '#215B63', '#AAFFC7', '#124170',
    '#5aad7f', '#1a4a50', '#88d4ab', '#0d3060',
    '#4ea87a', '#33778a', '#c8f5df',
];

type Tab = 'severity' | 'ml';

export default function ThreatDistributionWidget() {
    const [tab, setTab] = useState<Tab>('severity');
    const [severityData, setSeverityData] = useState<{ name: string; value: number; color: string }[]>([]);
    const [mlData, setMlData] = useState<{ name: string; value: number; color: string }[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        async function load() {
            try {
                const [severity, mlClasses] = await Promise.all([
                    alertsService.getSeverityCounts(),
                    mlService.getMlClassDistribution(),
                ]);

                setSeverityData([
                    { name: 'Critical', value: severity.critical || 0, color: SEVERITY_COLOURS.Critical },
                    { name: 'High',     value: severity.high     || 0, color: SEVERITY_COLOURS.High },
                    { name: 'Medium',   value: severity.medium   || 0, color: SEVERITY_COLOURS.Medium },
                    { name: 'Low',      value: severity.low      || 0, color: SEVERITY_COLOURS.Low },
                ]);

                const mlEntries = Object.entries(mlClasses)
                    .sort(([, a], [, b]) => b - a)
                    .slice(0, 8);
                setMlData(mlEntries.map(([name, value], i) => ({
                    name,
                    value,
                    color: ML_CLASS_COLOURS[i % ML_CLASS_COLOURS.length],
                })));
            } catch (err) {
                console.error('ThreatDistribution load error', err);
            } finally {
                setLoading(false);
            }
        }
        load();
        const id = setInterval(load, 30_000);
        return () => clearInterval(id);
    }, []);

    const activeData = tab === 'severity' ? severityData : mlData;
    const total = activeData.reduce((a, d) => a + d.value, 0);

    const TabBtn = ({ id, label }: { id: Tab; label: string }) => (
        <button
            onClick={() => setTab(id)}
            style={{
                padding: '0.2rem 0.6rem',
                borderRadius: '4px',
                border: 'none',
                cursor: 'pointer',
                fontSize: '0.7rem',
                fontWeight: 700,
                fontFamily: 'var(--font-sans)',
                background: tab === id ? '#67C090' : 'transparent',
                color: tab === id ? '#124170' : 'var(--text-secondary)',
                transition: 'all 0.2s',
            }}
        >
            {label}
        </button>
    );

    return (
        <div className={styles.coolCard}>
            <div className={styles.coolCardHeader}>
                <h3 className={styles.coolCardTitle}>Threat Distribution</h3>
                <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
                    {tab === 'ml' && <BrainCircuit size={13} color="var(--text-tertiary)" />}
                    <Shield size={14} className={styles.cardIcon} />
                </div>
            </div>

            {/* Tab switcher */}
            <div style={{ display: 'flex', gap: '0.25rem', marginBottom: '0.5rem', background: 'var(--bg-tertiary)', borderRadius: '6px', padding: '0.2rem' }}>
                <TabBtn id="severity" label="By Severity" />
                <TabBtn id="ml" label="By ML Class" />
            </div>

            {loading ? (
                <div style={{ textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '0.8rem', paddingTop: '1rem' }}>Loading…</div>
            ) : (
                <div className={styles.donutContainer}>
                    <div className={styles.chartWrapper}>
                        <ResponsiveContainer width="100%" height={160}>
                            <PieChart>
                                <Pie
                                    data={activeData}
                                    cx="50%" cy="50%"
                                    innerRadius={52} outerRadius={72}
                                    paddingAngle={3}
                                    dataKey="value"
                                >
                                    {activeData.map((entry, i) => (
                                        <Cell key={i} fill={entry.color} stroke="none" />
                                    ))}
                                </Pie>
                                <Tooltip
                                    contentStyle={{ background: 'var(--chart-tooltip-bg)', border: '1px solid var(--border-primary)', borderRadius: 'var(--radius-sm)', fontSize: '13px', fontFamily: 'var(--font-data)', color: 'var(--chart-tooltip-text)' }}
                                    formatter={(v: any) => [v, 'Alerts']}
                                />
                            </PieChart>
                        </ResponsiveContainer>
                        <div className={styles.donutCenter}>
                            <span className={styles.centerValue}>{total}</span>
                            <span className={styles.centerLabel}>Active</span>
                        </div>
                    </div>
                    <div className={styles.donutLegend}>
                        {activeData.map((item, i) => (
                            <div key={i} className={styles.legendItem}>
                                <div className={styles.legendDot} style={{ background: item.color }} />
                                <span className={styles.legendLabel}>{item.name}</span>
                                <span className={styles.legendValue}>{item.value}</span>
                            </div>
                        ))}
                        {activeData.length === 0 && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>No ML alerts yet</div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
