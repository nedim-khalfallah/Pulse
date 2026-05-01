'use client';

import { useEffect, useState } from 'react';
import { BrainCircuit, CheckCircle2, XCircle, BarChart2, Shield, Activity, Layers } from 'lucide-react';
import {
    BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
    PieChart, Pie,
} from 'recharts';
import { mlService } from '@/lib/api-services';

// ─── Types ────────────────────────────────────────────────────────────────────

interface ModelStatus {
    pipeline: string;
    version: string;
    trainedAt: string;
    macroF1: number;
    weightedF1?: number;
    threshold: number;
    perClassThresholds?: Record<string, number>;
    classes: string[];
    datasets: string[];
    loaded: boolean;
    architecture?: string;
}

interface SourceStats { rule: number; ml: number; hybrid: number; total: number; }

// ─── Colours ──────────────────────────────────────────────────────────────────

const CLASS_COLOURS = [
    '#6366F1','#EC4899','#14B8A6','#F97316',
    '#8B5CF6','#06B6D4','#F43F5E','#84CC16',
    '#0EA5E9','#A78BFA','#FBBF24',
];

const SOURCE_COLOURS: Record<string, string> = {
    Rule: '#6366F1', ML: '#EC4899', Hybrid: '#14B8A6',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const f1Colour = (f1: number) =>
    f1 >= 0.7 ? '#10B981' : f1 >= 0.5 ? '#F59E0B' : '#EF4444';

const pipelineLabel = (p: string) =>
    p === 'network' ? '🌐 Network' : p === 'host' ? '🖥️ Host' : p;

// ─── Model Card ───────────────────────────────────────────────────────────────

function ModelCard({ model }: { model: ModelStatus }) {
    const f1  = model.macroF1 ?? 0;
    const wf1 = model.weightedF1 ?? 0;
    const pct = Math.round(f1 * 100);
    const wPct = Math.round(wf1 * 100);
    const color = f1Colour(f1);

    const hasPerClass = model.perClassThresholds && Object.keys(model.perClassThresholds).length > 0;

    return (
        <div style={{
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-medium)',
            borderRadius: '12px',
            padding: '1.5rem',
            flex: '1 1 300px',
            minWidth: '280px',
        }}>
            {/* Card header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: 'rgba(99,102,241,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <BrainCircuit size={20} color="#6366F1" />
                    </div>
                    <div>
                        <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text-primary)' }}>
                            {pipelineLabel(model.pipeline)} Model
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>{model.version}</div>
                    </div>
                </div>
                {model.loaded
                    ? <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.7rem', color: '#10B981', fontWeight: 600 }}><CheckCircle2 size={14} /> Loaded</span>
                    : <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.7rem', color: '#EF4444', fontWeight: 600 }}><XCircle size={14} /> Offline</span>
                }
            </div>

            {/* Architecture badge */}
            {model.architecture && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '1rem' }}>
                    <Layers size={12} color="var(--text-tertiary)" />
                    <span style={{ fontSize: '0.65rem', color: 'var(--text-tertiary)', fontStyle: 'italic' }}>{model.architecture}</span>
                </div>
            )}

            {/* Macro-F1 meter */}
            <div style={{ marginBottom: '0.6rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '4px' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Macro-F1</span>
                    <span style={{ fontWeight: 700, color }}>{pct}%</span>
                </div>
                <div style={{ height: '6px', background: 'var(--bg-tertiary)', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: '3px', transition: 'width 0.8s ease' }} />
                </div>
            </div>

            {/* Weighted-F1 meter (secondary) */}
            {wf1 > 0 && (
                <div style={{ marginBottom: '1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', marginBottom: '4px' }}>
                        <span style={{ color: 'var(--text-tertiary)' }}>Weighted-F1</span>
                        <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>{wPct}%</span>
                    </div>
                    <div style={{ height: '4px', background: 'var(--bg-tertiary)', borderRadius: '2px', overflow: 'hidden' }}>
                        <div style={{ width: `${wPct}%`, height: '100%', background: 'rgba(99,102,241,0.5)', borderRadius: '2px', transition: 'width 0.8s ease' }} />
                    </div>
                </div>
            )}

            {/* Metadata grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', marginBottom: '1rem' }}>
                {[
                    {
                        label: 'Threshold',
                        value: hasPerClass
                            ? `Per-class (avg ${(model.threshold * 100).toFixed(0)}%)`
                            : `${(model.threshold * 100).toFixed(0)}%`,
                    },
                    { label: 'Classes', value: model.classes.length },
                    { label: 'Datasets', value: model.datasets?.length ?? '–' },
                    { label: 'Trained', value: model.trainedAt ? new Date(model.trainedAt).toLocaleDateString() : '–' },
                ].map(({ label, value }) => (
                    <div key={label} style={{ background: 'var(--bg-tertiary)', borderRadius: '8px', padding: '0.5rem 0.7rem' }}>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</div>
                        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)', marginTop: '2px' }}>{value}</div>
                    </div>
                ))}
            </div>

            {/* Per-class threshold table (collapsed by default, shown inline for visibility) */}
            {hasPerClass && (
                <div style={{ marginBottom: '1rem' }}>
                    <div style={{ fontSize: '0.65rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.4rem' }}>Per-class Thresholds</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        {Object.entries(model.perClassThresholds!).map(([cls, thr]) => (
                            <div key={cls} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>{cls}</span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                    <div style={{ width: '60px', height: '4px', background: 'var(--bg-tertiary)', borderRadius: '2px' }}>
                                        <div style={{ width: `${Math.round(thr * 100)}%`, height: '100%', background: f1Colour(thr), borderRadius: '2px' }} />
                                    </div>
                                    <span style={{ fontSize: '0.6rem', color: 'var(--text-tertiary)', minWidth: '28px', textAlign: 'right' }}>{Math.round(thr * 100)}%</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Classes list */}
            <div>
                <div style={{ fontSize: '0.65rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.4rem' }}>Detects</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                    {model.classes.map((cls, i) => (
                        <span key={cls} style={{
                            padding: '2px 8px', borderRadius: '12px', fontSize: '0.65rem', fontWeight: 600,
                            background: `${CLASS_COLOURS[i % CLASS_COLOURS.length]}22`,
                            color: CLASS_COLOURS[i % CLASS_COLOURS.length],
                        }}>{cls}</span>
                    ))}
                </div>
            </div>
        </div>
    );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ModelsPage() {
    const [models, setModels] = useState<ModelStatus[]>([]);
    const [classData, setClassData] = useState<{ name: string; value: number }[]>([]);
    const [sourceData, setSourceData] = useState<{ name: string; value: number }[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        async function load() {
            try {
                const [status, classes, sources] = await Promise.all([
                    mlService.getModelStatus(),
                    mlService.getGlobalMlClassDistribution(),
                    mlService.getGlobalDetectionSourceStats(),
                ]);
                setModels(status);
                setClassData(
                    Object.entries(classes)
                        .sort(([, a], [, b]) => b - a)
                        .slice(0, 10)
                        .map(([name, value]) => ({ name, value }))
                );
                setSourceData([
                    { name: 'Rule',   value: sources.rule },
                    { name: 'ML',     value: sources.ml },
                    { name: 'Hybrid', value: sources.hybrid },
                ].filter(d => d.value > 0));
            } catch (err) {
                console.error('Models page load error', err);
            } finally {
                setLoading(false);
            }
        }
        load();
        const id = setInterval(load, 60_000);
        return () => clearInterval(id);
    }, []);

    const totalAlerts = sourceData.reduce((a, d) => a + d.value, 0);

    return (
        <div style={{ padding: '2rem', maxWidth: '1400px', margin: '0 auto' }}>

            {/* Page header */}
            <div style={{ marginBottom: '2rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                    <BrainCircuit size={28} color="#6366F1" />
                    <h1 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                        ML Model Health
                    </h1>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
                    Live status of deployed V3 detection models, global ML alert statistics, and attack class distribution across all clients.
                </p>
            </div>

            {/* Global stats strip */}
            {!loading && (
                <div style={{ display: 'flex', gap: '1rem', marginBottom: '2rem', flexWrap: 'wrap' }}>
                    {[
                        { icon: <BrainCircuit size={18} color="#6366F1" />, label: 'Models Deployed',    value: models.filter(m => m.loaded).length },
                        { icon: <Activity size={18} color="#EC4899" />,     label: 'ML Alerts (All Time)', value: (sourceData.find(d => d.name === 'ML')?.value ?? 0) + (sourceData.find(d => d.name === 'Hybrid')?.value ?? 0) },
                        { icon: <Shield size={18} color="#14B8A6" />,       label: 'Total Alerts',         value: totalAlerts },
                        { icon: <BarChart2 size={18} color="#F97316" />,    label: 'ML Attack Classes',    value: classData.length },
                    ].map(({ icon, label, value }) => (
                        <div key={label} style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-medium)', borderRadius: '10px', padding: '1rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem', flex: '1 1 160px' }}>
                            <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'var(--bg-tertiary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                {icon}
                            </div>
                            <div>
                                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1 }}>{value}</div>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', marginTop: '2px' }}>{label}</div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Model cards */}
            <section style={{ marginBottom: '2.5rem' }}>
                <h2 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '1rem' }}>Pipeline Status</h2>
                {loading ? (
                    <div style={{ color: 'var(--text-tertiary)', fontSize: '0.9rem' }}>Loading models…</div>
                ) : models.length === 0 ? (
                    <div style={{ color: 'var(--text-tertiary)', fontSize: '0.9rem' }}>No model metadata available.</div>
                ) : (
                    <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
                        {models.map(m => <ModelCard key={m.pipeline} model={m} />)}
                    </div>
                )}
            </section>

            {/* Charts row */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' } as any}>

                {/* Attack class bar chart */}
                <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-medium)', borderRadius: '12px', padding: '1.25rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                        <BrainCircuit size={16} color="#EC4899" />
                        <h3 style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)', margin: 0 }}>Top ML Attack Classes (Global)</h3>
                    </div>
                    {classData.length === 0 ? (
                        <div style={{ height: '200px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tertiary)', fontSize: '0.85rem' }}>
                            No ML alerts recorded yet
                        </div>
                    ) : (
                        <ResponsiveContainer width="100%" height={240}>
                            <BarChart data={classData} layout="vertical" margin={{ left: 0, right: 16, top: 0, bottom: 0 }}>
                                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--text-tertiary)' }} />
                                <YAxis type="category" dataKey="name" width={120} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--text-secondary)' }} />
                                <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-medium)', borderRadius: '8px', fontSize: '0.75rem' }} cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={(v: number) => [v, 'Alerts']} />
                                <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={16}>
                                    {classData.map((_, i) => <Cell key={i} fill={CLASS_COLOURS[i % CLASS_COLOURS.length]} />)}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    )}
                </div>

                {/* Detection source pie */}
                <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-medium)', borderRadius: '12px', padding: '1.25rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                        <Shield size={16} color="#14B8A6" />
                        <h3 style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)', margin: 0 }}>Detection Source Breakdown (Global)</h3>
                    </div>
                    {sourceData.length === 0 ? (
                        <div style={{ height: '200px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tertiary)', fontSize: '0.85rem' }}>
                            No alerts recorded yet
                        </div>
                    ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
                            <ResponsiveContainer width="55%" height={200}>
                                <PieChart>
                                    <Pie data={sourceData} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={3} dataKey="value">
                                        {sourceData.map((entry, i) => <Cell key={i} fill={SOURCE_COLOURS[entry.name] ?? CLASS_COLOURS[i]} stroke="none" />)}
                                    </Pie>
                                    <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-medium)', borderRadius: '8px', fontSize: '0.75rem' }} formatter={(v: number) => [v, 'Alerts']} />
                                </PieChart>
                            </ResponsiveContainer>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                {sourceData.map((d, i) => {
                                    const color = SOURCE_COLOURS[d.name] ?? CLASS_COLOURS[i];
                                    const pct = totalAlerts > 0 ? Math.round((d.value / totalAlerts) * 100) : 0;
                                    return (
                                        <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                            <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: color, flexShrink: 0 }} />
                                            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', minWidth: '52px' }}>{d.name}</span>
                                            <span style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)' }}>{d.value}</span>
                                            <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>({pct}%)</span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Footer note */}
            <p style={{ marginTop: '2rem', fontSize: '0.7rem', color: 'var(--text-tertiary)', textAlign: 'center' }}>
                Model metadata is read from <code>detection-engine/ml_v3/models/</code>. Alert statistics auto-refresh every 60 seconds.
            </p>
        </div>
    );
}
