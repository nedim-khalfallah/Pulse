'use client';

import { useEffect, useState } from 'react';
import { BrainCircuit, CheckCircle2, XCircle, BarChart2, Shield, Activity, Layers, Database, Globe, Server } from 'lucide-react';
import {
    BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
    PieChart, Pie,
} from 'recharts';
import { motion, AnimatePresence } from 'framer-motion';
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
    p === 'network' ? 'Network' : p === 'host' ? 'Host' : p;

const containerVariants = {
    hidden: { opacity: 0 },
    show: {
        opacity: 1,
        transition: { staggerChildren: 0.04 }
    }
};

const itemVariants = {
    hidden: { y: 8, opacity: 0 },
    show: { y: 0, opacity: 1, transition: { type: 'spring', stiffness: 140, damping: 18 } }
};

// ─── Model Card ───────────────────────────────────────────────────────────────

function ModelCard({ model }: { model: ModelStatus }) {
    const f1  = model.macroF1 ?? 0;
    const wf1 = model.weightedF1 ?? 0;
    const pct = Math.round(f1 * 100);
    const wPct = Math.round(wf1 * 100);
    const color = f1Colour(f1);

    const hasPerClass = model.perClassThresholds && Object.keys(model.perClassThresholds).length > 0;

    return (
        <motion.div 
            variants={itemVariants} 
            className="card p-6 flex-1 min-w-[320px] border border-border-primary/45 hover:border-brand-teal/35 hover:shadow-lg transition-all duration-300 bg-bg-secondary/40 backdrop-blur-md flex flex-col justify-between"
        >
            <div>
                {/* Card header */}
                <div className="flex items-center justify-between mb-5">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-brand-teal/10 flex items-center justify-center border border-brand-teal/20">
                            {model.pipeline === 'network' ? (
                                <Globe className="w-5 h-5 text-brand-teal" />
                            ) : (
                                <Server className="w-5 h-5 text-brand-teal" />
                            )}
                        </div>
                        <div>
                            <div className="font-bold text-base text-text-primary capitalize">
                                {pipelineLabel(model.pipeline)} Pipeline
                            </div>
                            <div className="text-[10px] text-text-tertiary font-mono font-bold mt-0.5">{model.version}</div>
                        </div>
                    </div>
                    {model.loaded
                        ? <span className="flex items-center gap-1.5 text-xs text-status-success font-bold bg-status-success/10 border border-status-success/20 px-2.5 py-0.5 rounded-full"><CheckCircle2 className="w-3 h-3" /> Loaded</span>
                        : <span className="flex items-center gap-1.5 text-xs text-status-danger font-bold bg-status-danger/10 border border-status-danger/20 px-2.5 py-0.5 rounded-full"><XCircle className="w-3.5 h-3.5" /> Offline</span>
                    }
                </div>

                {/* Architecture badge */}
                {model.architecture && (
                    <div className="flex items-center gap-1.5 mb-5 px-2.5 py-1 bg-bg-tertiary/60 border border-border-primary/40 rounded-md w-fit">
                        <Layers className="w-3.5 h-3.5 text-text-secondary" />
                        <span className="text-[10px] text-text-secondary font-mono font-bold tracking-tight">{model.architecture}</span>
                    </div>
                )}

                {/* Macro-F1 meter */}
                <div className="mb-4">
                    <div className="flex justify-between text-[10px] mb-1.5 uppercase tracking-wider font-bold">
                        <span className="text-text-secondary">Macro-F1 Core accuracy</span>
                        <span style={{ color }}>{pct}%</span>
                    </div>
                    <div className="h-2 bg-bg-tertiary/80 rounded-full overflow-hidden border border-border-primary/30">
                        <div className="h-full rounded-full transition-all duration-1000 ease-out" style={{ width: `${pct}%`, background: color }} />
                    </div>
                </div>

                {/* Weighted-F1 meter (secondary) */}
                {wf1 > 0 && (
                    <div className="mb-5">
                        <div className="flex justify-between text-[10px] mb-1.5 uppercase tracking-wider font-bold">
                            <span className="text-text-tertiary">Weighted-F1 (Volume biased)</span>
                            <span className="text-text-secondary">{wPct}%</span>
                        </div>
                        <div className="h-1.5 bg-bg-tertiary/60 rounded-full overflow-hidden border border-border-primary/20">
                            <div className="h-full rounded-full transition-all duration-1000 ease-out bg-brand-teal/60" style={{ width: `${wPct}%` }} />
                        </div>
                    </div>
                )}

                {/* Metadata grid */}
                <div className="grid grid-cols-2 gap-3 mb-5">
                    {[
                        { label: 'Threshold', value: hasPerClass ? `Per-class` : `${(model.threshold * 100).toFixed(0)}%` },
                        { label: 'Classes count', value: model.classes.length },
                        { label: 'Datasets', value: model.datasets?.length ?? '–' },
                        { label: 'Trained on', value: model.trainedAt ? new Date(model.trainedAt).toLocaleDateString() : '–' },
                    ].map(({ label, value }) => (
                        <div key={label} className="bg-bg-tertiary/30 border border-border-primary/40 rounded-lg p-2.5">
                            <div className="text-[9px] text-text-tertiary uppercase tracking-wider font-bold">{label}</div>
                            <div className="font-bold text-xs text-text-primary mt-0.5">{value}</div>
                        </div>
                    ))}
                </div>

                {/* Per-class threshold table */}
                {hasPerClass && (
                    <div className="mb-5 bg-bg-tertiary/40 border border-border-primary/30 p-3 rounded-lg">
                        <div className="text-[9px] text-text-secondary uppercase tracking-wider font-bold mb-3">Per-class Thresholds</div>
                        <div className="flex flex-col gap-2">
                            {Object.entries(model.perClassThresholds!).map(([cls, thr]) => (
                                <div key={cls} className="flex justify-between items-center">
                                    <span className="text-[10px] text-text-secondary font-medium truncate pr-2">{cls}</span>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <div className="w-16 h-1.5 bg-bg-primary/50 rounded-full overflow-hidden border border-border-primary/20">
                                            <div className="h-full rounded-full" style={{ width: `${Math.round(thr * 100)}%`, background: f1Colour(thr) }} />
                                        </div>
                                        <span className="text-[9px] text-text-secondary font-mono w-6 text-right font-bold">{Math.round(thr * 100)}%</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {/* Classes list */}
            <div className="pt-3 border-t border-border-primary/20">
                <div className="text-[9px] text-text-tertiary uppercase tracking-wider font-bold mb-2">Class Detections</div>
                <div className="flex flex-wrap gap-1">
                    {model.classes.map((cls, i) => (
                        <span key={cls} className="px-2 py-0.5 rounded text-[10px] font-bold border tracking-tight"
                            style={{
                                background: `${CLASS_COLOURS[i % CLASS_COLOURS.length]}10`,
                                color: CLASS_COLOURS[i % CLASS_COLOURS.length],
                                borderColor: `${CLASS_COLOURS[i % CLASS_COLOURS.length]}20`
                            }}>
                            {cls}
                        </span>
                    ))}
                </div>
            </div>
        </motion.div>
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
        <motion.div 
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="space-y-6 pb-16 text-text-primary"
        >
            {/* Page header */}
            <motion.div variants={itemVariants} className="flex flex-col gap-2">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-display font-medium tracking-tight text-brand-teal">
                            ML Model Health
                        </h1>
                        <p className="text-xs text-text-tertiary mt-0.5">
                            Live status of deployed V3 detection models, global ML alert statistics, and attack class distribution.
                        </p>
                    </div>
                </div>
            </motion.div>

            {/* Inline Stats Ticker Row */}
            <motion.div 
                variants={itemVariants}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 text-xs text-text-secondary font-medium pt-1.5 pb-2.5 border-y border-border-primary/20"
            >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <span className="flex items-center gap-1.5">
                        <BrainCircuit className="w-3.5 h-3.5 text-brand-teal" />
                        Models Deployed: <strong className="text-text-primary">{models.filter(m => m.loaded).length}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>

                    <span className="flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-brand-sage" />
                        ML Detections: <strong className="text-text-primary">{(sourceData.find(d => d.name === 'ML')?.value ?? 0) + (sourceData.find(d => d.name === 'Hybrid')?.value ?? 0)}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>

                    <span className="flex items-center gap-1.5">
                        <Database className="w-3.5 h-3.5 text-blue-400" />
                        Threat Categories: <strong className="text-text-primary">{classData.length}</strong>
                    </span>
                </div>

                <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-status-success animate-pulse"></span>
                    Live Monitor: <strong className="text-status-success tracking-wide uppercase text-[10px]">ACTIVE</strong>
                </div>
            </motion.div>

            {/* Model cards grid */}
            <motion.section variants={itemVariants} className="space-y-3.5">
                <h2 className="text-sm font-bold uppercase tracking-wider text-text-secondary">Pipeline Status</h2>
                {loading ? (
                    <div className="p-16 flex items-center justify-center text-text-tertiary text-xs">
                        <RefreshCw className="w-4 h-4 animate-spin mr-3 text-brand-sage" /> Loading machine learning models...
                    </div>
                ) : models.length === 0 ? (
                    <div className="card p-12 text-center border border-border-primary/45 shadow-sm">
                        <BrainCircuit className="w-10 h-10 mx-auto text-text-tertiary/40 mb-3" />
                        <h4 className="text-sm font-bold text-text-primary mb-1">No Model Metadata Available</h4>
                        <p className="text-xs text-text-tertiary">Check model deployment paths inside your container.</p>
                    </div>
                ) : (
                    <div className="flex flex-wrap gap-4">
                        {models.map(m => <ModelCard key={m.pipeline} model={m} />)}
                    </div>
                )}
            </motion.section>

            {/* Charts row */}
            <motion.div variants={itemVariants} className="grid grid-cols-1 lg:grid-cols-2 gap-6">

                {/* Attack class bar chart */}
                <div className="card p-6 border border-border-primary/45 bg-bg-secondary/40 backdrop-blur-md">
                    <div className="flex items-center gap-2.5 mb-6">
                        <Activity className="w-5 h-5 text-brand-sage" />
                        <h3 className="font-bold text-base text-text-primary">Top ML Attack Classes (Global)</h3>
                    </div>
                    {classData.length === 0 ? (
                        <div className="h-[260px] flex items-center justify-center text-text-tertiary text-xs border border-dashed border-border-primary/30 rounded-lg">
                            No ML alerts recorded yet
                        </div>
                    ) : (
                        <ResponsiveContainer width="100%" height={260}>
                            <BarChart data={classData} layout="vertical" margin={{ left: 0, right: 16, top: 0, bottom: 0 }}>
                                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--text-tertiary)', fontWeight: 600 }} />
                                <YAxis type="category" dataKey="name" width={120} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontWeight: 600 }} />
                                <Tooltip 
                                    cursor={{ fill: 'rgba(255,255,255,0.03)' }} 
                                    contentStyle={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-primary)', borderRadius: '8px', fontSize: '11px', color: 'var(--text-primary)' }} 
                                    formatter={(v: any) => [v, 'Alerts']} 
                                />
                                <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={16}>
                                    {classData.map((_, i) => <Cell key={i} fill={CLASS_COLOURS[i % CLASS_COLOURS.length]} />)}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    )}
                </div>

                {/* Detection source pie */}
                <div className="card p-6 border border-border-primary/45 bg-bg-secondary/40 backdrop-blur-md">
                    <div className="flex items-center gap-2.5 mb-6">
                        <Shield className="w-5 h-5 text-brand-teal" />
                        <h3 className="font-bold text-base text-text-primary">Detection Source Breakdown</h3>
                    </div>
                    {sourceData.length === 0 ? (
                        <div className="h-[260px] flex items-center justify-center text-text-tertiary text-xs border border-dashed border-border-primary/30 rounded-lg">
                            No alerts recorded yet
                        </div>
                    ) : (
                        <div className="flex items-center justify-between gap-6 h-[260px]">
                            <ResponsiveContainer width="55%" height="100%">
                                <PieChart>
                                    <Pie data={sourceData} cx="50%" cy="50%" innerRadius={65} outerRadius={90} paddingAngle={4} dataKey="value" stroke="none">
                                        {sourceData.map((entry, i) => <Cell key={i} fill={SOURCE_COLOURS[entry.name] ?? CLASS_COLOURS[i]} />)}
                                    </Pie>
                                    <Tooltip 
                                        contentStyle={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-primary)', borderRadius: '8px', fontSize: '11px', color: 'var(--text-primary)' }} 
                                        formatter={(v: any) => [v, 'Alerts']} 
                                    />
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="flex flex-col gap-4 w-[40%]">
                                {sourceData.map((d, i) => {
                                    const color = SOURCE_COLOURS[d.name] ?? CLASS_COLOURS[i];
                                    const pct = totalAlerts > 0 ? Math.round((d.value / totalAlerts) * 100) : 0;
                                    return (
                                        <div key={d.name} className="flex items-center gap-3">
                                            <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: color }} />
                                            <div>
                                                <div className="text-xs font-bold text-text-primary flex items-center gap-1.5">
                                                    {d.value} <span className="text-[10px] font-normal text-text-tertiary">({pct}%)</span>
                                                </div>
                                                <div className="text-[10px] text-text-secondary font-semibold uppercase tracking-wider mt-0.5">{d.name}</div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </motion.div>

            {/* Footer note */}
            <motion.p variants={itemVariants} className="mt-8 text-[10px] text-text-tertiary text-center">
                Model metadata is read from <code className="font-mono text-[9px] bg-bg-tertiary px-1.5 py-0.5 rounded border border-border-primary/45 text-text-secondary">detection-engine/ml_v3/models/</code>. Alert statistics auto-refresh every 60 seconds.
            </motion.p>
        </motion.div>
    );
}
