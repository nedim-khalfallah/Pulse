'use client';

import { useEffect, useState } from 'react';
import { BrainCircuit } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { mlService } from '@/lib/api-services';

const COLOURS = [
    '#6366F1','#EC4899','#14B8A6','#F97316',
    '#8B5CF6','#06B6D4','#F43F5E','#84CC16',
    '#0EA5E9','#A78BFA','#FBBF24',
];

const SOURCE_COLOURS: Record<string, string> = {
    rule: '#6366F1', ml: '#EC4899', hybrid: '#14B8A6',
};

type View = 'classes' | 'sources';

export default function MlThreatClassWidget() {
    const [classData, setClassData] = useState<{ name: string; count: number }[]>([]);
    const [sourceData, setSourceData] = useState<{ name: string; count: number }[]>([]);
    const [view, setView] = useState<View>('classes');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        async function load() {
            try {
                const [classes, sources] = await Promise.all([
                    mlService.getTopMlClasses(8),
                    mlService.getDetectionSourceStats(),
                ]);
                setClassData(classes.map(c => ({ name: c.mlClass, count: c.count })));
                setSourceData([
                    { name: 'Rule', count: sources.rule },
                    { name: 'ML', count: sources.ml },
                    { name: 'Hybrid', count: sources.hybrid },
                ].filter(d => d.count > 0));
            } catch (e) {
                console.error('MlThreatClass load error', e);
            } finally {
                setLoading(false);
            }
        }
        load();
        const id = setInterval(load, 30_000);
        return () => clearInterval(id);
    }, []);

    const activeData = view === 'classes' ? classData : sourceData;
    const empty = !loading && activeData.length === 0;

    return (
        <div style={{ height: '100%', padding: '0.75rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <BrainCircuit size={15} color="#EC4899" />
                    <span style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                        ML Threat Intelligence
                    </span>
                </div>
                {/* Tab switcher */}
                <div style={{ display: 'flex', gap: '0.2rem', background: 'var(--bg-tertiary)', borderRadius: '6px', padding: '2px' }}>
                    {(['classes', 'sources'] as View[]).map(v => (
                        <button
                            key={v}
                            onClick={() => setView(v)}
                            style={{
                                padding: '2px 8px', borderRadius: '4px', border: 'none', cursor: 'pointer',
                                fontSize: '0.65rem', fontWeight: 600, transition: 'all 0.2s',
                                background: view === v ? 'var(--accent-primary, #6366F1)' : 'transparent',
                                color: view === v ? '#fff' : 'var(--text-secondary)',
                            }}
                        >
                            {v === 'classes' ? 'Attack Classes' : 'Sources'}
                        </button>
                    ))}
                </div>
            </div>

            {/* Chart */}
            <div style={{ flex: 1, minHeight: 0 }}>
                {loading ? (
                    <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tertiary)', fontSize: '0.8rem' }}>
                        Loading ML data…
                    </div>
                ) : empty ? (
                    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                        <BrainCircuit size={32} color="var(--text-tertiary)" />
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', textAlign: 'center' }}>
                            No ML detections yet.<br />ML alerts appear here as they are generated.
                        </span>
                    </div>
                ) : (
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={activeData} layout="vertical" margin={{ left: 4, right: 16, top: 0, bottom: 0 }}>
                            <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--text-tertiary)' }} />
                            <YAxis
                                type="category" dataKey="name" width={view === 'classes' ? 100 : 56}
                                axisLine={false} tickLine={false}
                                tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                            />
                            <Tooltip
                                contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-medium)', borderRadius: '8px', fontSize: '0.75rem' }}
                                cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                                formatter={(v: number) => [v, 'Alerts']}
                            />
                            <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={18}>
                                {activeData.map((entry, i) => (
                                    <Cell
                                        key={entry.name}
                                        fill={view === 'sources'
                                            ? SOURCE_COLOURS[entry.name.toLowerCase()] ?? COLOURS[i]
                                            : COLOURS[i % COLOURS.length]}
                                    />
                                ))}
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                )}
            </div>

            {/* Footer badge */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.62rem', color: 'var(--text-tertiary)' }}>
                <BrainCircuit size={10} />
                Powered by Pulse ML Detection Engine
            </div>
        </div>
    );
}
