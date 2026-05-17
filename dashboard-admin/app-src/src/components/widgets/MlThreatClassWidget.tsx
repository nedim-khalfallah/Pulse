// @ts-nocheck
'use client';

import { useEffect, useState } from 'react';
import { BrainCircuit } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { mlService } from '@/lib/api-services';

const COLOURS = [
    '#67C090','#215B63','#AAFFC7','#124170',
    '#5aad7f','#1a4a50','#88d4ab','#0d3060',
    '#4ea87a','#33778a','#c8f5df',
];

const SOURCE_COLOURS: Record<string, string> = {
    rule: '#215B63', ml: '#67C090', hybrid: '#AAFFC7',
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
                    <BrainCircuit size={15} color="#67C090" />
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
                                background: view === v ? '#67C090' : 'transparent',
                                color: view === v ? '#124170' : 'var(--text-secondary)',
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
                                contentStyle={{ background: 'var(--chart-tooltip-bg)', border: '1px solid var(--border-primary)', borderRadius: 'var(--radius-sm)', fontSize: '13px', fontFamily: 'var(--font-data)', color: 'var(--chart-tooltip-text)' }}
                                cursor={{ fill: 'rgba(103,192,144,0.06)' }}
                                formatter={(v: any) => [v, 'Alerts']}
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
