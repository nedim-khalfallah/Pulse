'use client';

import { useEffect, useState } from 'react';
import { BrainCircuit, CheckCircle2, XCircle, BarChart2, Shield, Activity, Layers, Database } from 'lucide-react';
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
    '#215B63', // Teal
    '#67C090', // Sage
    '#124170', // Navy
    '#0284c7', // Info
    '#d97706', // Warning
    '#059669', // Success
    '#dc2626', // Critical
];

const SOURCE_COLOURS: Record<string, string> = {
    Rule: '#124170', ML: '#67C090', Hybrid: '#215B63',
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
        <div className="card p-6 flex-1 min-w-[320px] hover:-translate-y-1 hover:shadow-md transition-all duration-200">
            {/* Card header */}
            <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-brand-teal/10 flex items-center justify-center border border-brand-teal/20">
                        <BrainCircuit className="w-5 h-5 text-brand-teal" />
                    </div>
                    <div>
                        <div className="font-bold text-base text-text-primary capitalize">
                            {pipelineLabel(model.pipeline)} Model
                        </div>
                        <div className="text-xs text-text-tertiary font-mono mt-0.5">{model.version}</div>
                    </div>
                </div>
                {model.loaded
                    ? <span className="flex items-center gap-1.5 text-xs text-status-success font-semibold bg-status-success/10 border border-status-success/20 px-2.5 py-1 rounded-full"><CheckCircle2 className="w-3.5 h-3.5" /> Loaded</span>
                    : <span className="flex items-center gap-1.5 text-xs text-status-danger font-semibold bg-status-danger/10 border border-status-danger/20 px-2.5 py-1 rounded-full"><XCircle className="w-3.5 h-3.5" /> Offline</span>
                }
            </div>

            {/* Architecture badge */}
            {model.architecture && (
                <div className="flex items-center gap-1.5 mb-5 px-3 py-1.5 bg-bg-tertiary border border-border-medium rounded w-fit">
                    <Layers className="w-3.5 h-3.5 text-text-secondary" />
                    <span className="text-xs text-text-secondary font-mono">{model.architecture}</span>
                </div>
            )}

            {/* Macro-F1 meter */}
            <div className="mb-3">
                <div className="flex justify-between text-[11px] mb-1.5 uppercase tracking-wider font-semibold">
                    <span className="text-text-secondary">Macro-F1</span>
                    <span style={{ color }}>{pct}%</span>
                </div>
                <div className="h-2 bg-bg-tertiary rounded-full overflow-hidden border border-border-subtle">
                    <div className="h-full rounded-full transition-all duration-1000 ease-out" style={{ width: `${pct}%`, background: color }} />
                </div>
            </div>

            {/* Weighted-F1 meter (secondary) */}
            {wf1 > 0 && (
                <div className="mb-5">
                    <div className="flex justify-between text-[11px] mb-1.5 uppercase tracking-wider font-semibold">
                        <span className="text-text-tertiary">Weighted-F1</span>
                        <span className="text-text-secondary">{wPct}%</span>
                    </div>
                    <div className="h-1.5 bg-bg-tertiary rounded-full overflow-hidden">
                        <div className="h-full rounded-full transition-all duration-1000 ease-out bg-brand-teal/50" style={{ width: `${wPct}%` }} />
                    </div>
                </div>
            )}

            {/* Metadata grid */}
            <div className="grid grid-cols-2 gap-3 mb-5">
                {[
                    { label: 'Threshold', value: hasPerClass ? `Per-class` : `${(model.threshold * 100).toFixed(0)}%` },
                    { label: 'Classes', value: model.classes.length },
                    { label: 'Datasets', value: model.datasets?.length ?? '–' },
                    { label: 'Trained', value: model.trainedAt ? new Date(model.trainedAt).toLocaleDateString() : '–' },
                ].map(({ label, value }) => (
                    <div key={label} className="bg-bg-tertiary border border-border-medium rounded-[var(--radius-md)] p-3">
                        <div className="text-[10px] text-text-tertiary uppercase tracking-wider font-semibold">{label}</div>
                        <div className="font-bold text-sm text-text-primary mt-1">{value}</div>
                    </div>
                ))}
            </div>

            {/* Per-class threshold table */}
            {hasPerClass && (
                <div className="mb-5 bg-bg-tertiary border border-border-subtle p-3 rounded-[var(--radius-md)]">
                    <div className="text-[10px] text-text-secondary uppercase tracking-wider font-semibold mb-3">Per-class Thresholds</div>
                    <div className="flex flex-col gap-2.5">
                        {Object.entries(model.perClassThresholds!).map(([cls, thr]) => (
                            <div key={cls} className="flex justify-between items-center">
                                <span className="text-[11px] text-text-secondary font-medium truncate pr-2">{cls}</span>
                                <div className="flex items-center gap-2 shrink-0">
                                    <div className="w-16 h-1.5 bg-bg-primary rounded-full overflow-hidden border border-border-subtle">
                                        <div className="h-full rounded-full" style={{ width: `${Math.round(thr * 100)}%`, background: f1Colour(thr) }} />
                                    </div>
                                    <span className="text-[10px] text-text-secondary font-mono w-6 text-right">{Math.round(thr * 100)}%</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Classes list */}
            <div>
                <div className="text-[10px] text-text-tertiary uppercase tracking-wider font-semibold mb-2.5">Detects</div>
                <div className="flex flex-wrap gap-1.5">
                    {model.classes.map((cls, i) => (
                        <span key={cls} className="px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-semibold border"
                            style={{
                                background: `${CLASS_COLOURS[i % CLASS_COLOURS.length]}15`,
                                color: CLASS_COLOURS[i % CLASS_COLOURS.length],
                                borderColor: `${CLASS_COLOURS[i % CLASS_COLOURS.length]}30`
                            }}>
                            {cls}
                        </span>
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
        <div className="space-y-6 animate-fade-in relative">

            {/* Page header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary flex flex-wrap items-center gap-3">
                        ML Model Health
                        {!loading && (
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-status-success bg-status-success/10 border border-status-success/20 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                    <Activity className="w-3.5 h-3.5" /> Live Monitor
                                </span>
                                <span className="text-xs font-semibold text-brand-navy bg-brand-navy/10 border border-brand-navy/20 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                    <BrainCircuit className="w-3.5 h-3.5" /> {models.filter(m => m.loaded).length} Models
                                </span>
                                <span className="text-xs font-semibold text-brand-sage bg-brand-sage/10 border border-brand-sage/20 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                    <Activity className="w-3.5 h-3.5" /> {(sourceData.find(d => d.name === 'ML')?.value ?? 0) + (sourceData.find(d => d.name === 'Hybrid')?.value ?? 0)} ML Alerts
                                </span>
                                <span className="text-xs font-semibold text-status-warning bg-status-warning/10 border border-status-warning/20 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                    <Database className="w-3.5 h-3.5" /> {classData.length} Attack Classes
                                </span>
                            </div>
                        )}
                    </h1>
                    <p className="text-text-tertiary text-sm mt-2">
                        Live status of deployed V3 detection models, global ML alert statistics, and attack class distribution.
                    </p>
                </div>
            </div>



            {/* Model cards */}
            <section className="space-y-4">
                <h2 className="text-lg font-bold text-text-primary">Pipeline Status</h2>
                {loading ? (
                    <div className="flex items-center justify-center py-12 text-text-tertiary text-sm">Loading models...</div>
                ) : models.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-text-tertiary">
                        <BrainCircuit className="w-10 h-10 mb-3 opacity-20" />
                        <p>No model metadata available.</p>
                    </div>
                ) : (
                    <div className="flex flex-wrap gap-4">
                        {models.map(m => <ModelCard key={m.pipeline} model={m} />)}
                    </div>
                )}
            </section>

            {/* Charts row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

                {/* Attack class bar chart */}
                <div className="card p-6">
                    <div className="flex items-center gap-2 mb-6">
                        <Activity className="w-5 h-5 text-brand-sage" />
                        <h3 className="font-bold text-base text-text-primary">Top ML Attack Classes (Global)</h3>
                    </div>
                    {classData.length === 0 ? (
                        <div className="h-[240px] flex items-center justify-center text-text-tertiary text-sm">
                            No ML alerts recorded yet
                        </div>
                    ) : (
                        <ResponsiveContainer width="100%" height={260}>
                            <BarChart data={classData} layout="vertical" margin={{ left: 0, right: 16, top: 0, bottom: 0 }}>
                                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} />
                                <YAxis type="category" dataKey="name" width={130} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-medium)', borderRadius: 'var(--radius-lg)' }} formatter={(v: number) => [v, 'Alerts']} />
                                <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={20}>
                                    {classData.map((_, i) => <Cell key={i} fill={CLASS_COLOURS[i % CLASS_COLOURS.length]} />)}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    )}
                </div>

                {/* Detection source pie */}
                <div className="card p-6">
                    <div className="flex items-center gap-2 mb-6">
                        <Shield className="w-5 h-5 text-brand-teal" />
                        <h3 className="font-bold text-base text-text-primary">Detection Source Breakdown</h3>
                    </div>
                    {sourceData.length === 0 ? (
                        <div className="h-[240px] flex items-center justify-center text-text-tertiary text-sm">
                            No alerts recorded yet
                        </div>
                    ) : (
                        <div className="flex items-center h-[260px]">
                            <ResponsiveContainer width="55%" height="100%">
                                <PieChart>
                                    <Pie data={sourceData} cx="50%" cy="50%" innerRadius={70} outerRadius={95} paddingAngle={4} dataKey="value" stroke="none">
                                        {sourceData.map((entry, i) => <Cell key={i} fill={SOURCE_COLOURS[entry.name] ?? CLASS_COLOURS[i]} />)}
                                    </Pie>
                                    <Tooltip contentStyle={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-medium)', borderRadius: 'var(--radius-lg)' }} formatter={(v: number) => [v, 'Alerts']} />
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="flex flex-col gap-4">
                                {sourceData.map((d, i) => {
                                    const color = SOURCE_COLOURS[d.name] ?? CLASS_COLOURS[i];
                                    const pct = totalAlerts > 0 ? Math.round((d.value / totalAlerts) * 100) : 0;
                                    return (
                                        <div key={d.name} className="flex items-center gap-3">
                                            <div className="w-3 h-3 rounded-full shrink-0" style={{ background: color }} />
                                            <div>
                                                <div className="text-sm font-bold text-text-primary flex items-center gap-2">
                                                    {d.value} <span className="text-xs font-normal text-text-tertiary">({pct}%)</span>
                                                </div>
                                                <div className="text-xs text-text-secondary mt-0.5">{d.name}</div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Footer note */}
            <p className="mt-8 text-xs text-text-tertiary text-center">
                Model metadata is read from <code className="font-mono text-[10px] bg-bg-tertiary px-1.5 py-0.5 rounded border border-border-subtle text-text-secondary">detection-engine/ml_v3/models/</code>. Alert statistics auto-refresh every 60 seconds.
            </p>
        </div>
    );
}
