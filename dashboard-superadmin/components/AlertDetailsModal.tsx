'use client';

import { useState, useEffect } from 'react';
import { 
    X, AlertTriangle, Clock, Shield, FileText, ShieldAlert, 
    Copy, Check, Activity, Terminal, ArrowRight, Trash2, Power
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface AlertDetailsModalProps {
    alert: any | null;
    isOpen: boolean;
    onClose: () => void;
    onUpdate: (alertId: number, updates: any) => Promise<void>;
    onDelete: (alertId: number) => Promise<void>;
}

function MarkdownRenderer({ text }: { text: string }) {
    if (!text) return null;

    const parseInline = (line: string) => {
        const regex = /(\*\*.*?\*\*|`.*?`)/g;
        const matches = line.split(regex);
        
        return matches.map((part, idx) => {
            if (part.startsWith('**') && part.endsWith('**')) {
                return <strong key={idx} className="font-bold text-text-primary">{part.slice(2, -2)}</strong>;
            }
            if (part.startsWith('`') && part.endsWith('`')) {
                return (
                    <code key={idx} className="font-mono text-[10px] bg-bg-primary border border-border-primary/30 rounded px-1.5 py-0.5 text-brand-sage font-semibold">
                        {part.slice(1, -1)}
                    </code>
                );
            }
            return part;
        });
    };

    const lines = text.split('\n');
    return (
        <div className="space-y-1.5">
            {lines.map((line, idx) => {
                const trimmed = line.trim();
                if (!trimmed) return null;

                if (trimmed.startsWith('### ')) {
                    return (
                        <h3 key={idx} className="text-xs font-bold text-brand-teal mt-3 mb-1 flex items-center gap-1.5 font-data">
                            {parseInline(trimmed.substring(4))}
                        </h3>
                    );
                }
                if (trimmed.startsWith('#### ')) {
                    return (
                        <h4 key={idx} className="text-[10px] font-bold text-text-primary mt-2.5 mb-1 uppercase tracking-wider font-data">
                            {parseInline(trimmed.substring(5))}
                        </h4>
                    );
                }
                if (trimmed === '---') {
                    return <hr key={idx} className="border-border-primary/20 my-2" />;
                }
                if (trimmed.startsWith('* ')) {
                    return (
                        <div key={idx} className="flex items-start gap-1.5 pl-1.5 py-0.5">
                            <span className="text-brand-sage text-[10px] select-none mt-0.5 font-bold">•</span>
                            <span className="text-text-secondary flex-1 leading-relaxed text-xs">
                                {parseInline(trimmed.substring(2))}
                            </span>
                        </div>
                    );
                }

                const numMatch = trimmed.match(/^(\d+)\.\s(.*)/);
                if (numMatch) {
                    return (
                        <div key={idx} className="flex items-start gap-1.5 pl-1.5 py-0.5">
                            <span className="text-brand-teal text-[10px] font-bold select-none mt-0.5">{numMatch[1]}.</span>
                            <span className="text-text-secondary flex-1 leading-relaxed text-xs">
                                {parseInline(numMatch[2])}
                            </span>
                        </div>
                    );
                }

                return (
                    <p key={idx} className="text-text-secondary leading-relaxed text-xs py-0.5 pl-0.5">
                        {parseInline(trimmed)}
                    </p>
                );
            })}
        </div>
    );
}

export function AlertDetailsModal({ alert, isOpen, onClose, onUpdate, onDelete }: AlertDetailsModalProps) {
    const [activeTab, setActiveTab] = useState<'overview' | 'technical' | 'timeline' | 'actions'>('overview');
    const [updating, setUpdating] = useState(false);
    const [copied, setCopied] = useState(false);
    const [actionLoading, setActionLoading] = useState('');

    useEffect(() => {
        if (isOpen) {
            setActiveTab('overview');
            setCopied(false);
            setActionLoading('');
        }
    }, [isOpen]);

    if (!isOpen || !alert) return null;

    const handleQuickAction = async (action: string) => {
        setUpdating(true);
        setActionLoading(action);
        try {
            await onUpdate(alert.id, { currentState: action });
        } catch (error) {
            console.error('Failed to perform action:', error);
        } finally {
            setUpdating(false);
            setActionLoading('');
        }
    };

    const handleDelete = async () => {
        setActionLoading('delete');
        try {
            await onDelete(alert.id);
            onClose();
        } catch (error) {
            console.error('Failed to delete alert:', error);
        } finally {
            setActionLoading('');
        }
    };

    const getSeverityBadgeVariant = (severity: string) => {
        const s = severity?.toLowerCase();
        if (s === 'critical') return 'bg-status-critical/10 text-status-critical border-status-critical/20';
        if (s === 'high' || s === 'medium') return 'bg-status-warning/10 text-status-warning border-status-warning/20';
        return 'bg-status-success/10 text-status-success border-status-success/20';
    };

    const formatDate = (date: string) => {
        if (!date) return 'N/A';
        return new Date(date).toLocaleString();
    };

    const getRawEvidence = () => {
        if (alert.rawData) return alert.rawData;
        if (alert.context) {
            try {
                return JSON.stringify(alert.context, null, 2);
            } catch {
                return String(alert.context);
            }
        }
        return '';
    };

    const handleCopyEvidence = () => {
        const raw = getRawEvidence();
        if (!raw) return;
        navigator.clipboard.writeText(raw);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const getTechnicalMetadata = () => {
        const ctx = alert.context || {};
        const sourceIp = alert.sourceIp || ctx.source_ip || ctx.sourceIp || ctx.raw_event?.src_ip || ctx.raw_event?.source_ip || '';
        const destIp = alert.destIp || ctx.destination_ip || ctx.destIp || ctx.raw_event?.dst_ip || ctx.raw_event?.destination_ip || '';
        const sourcePort = alert.sourcePort || ctx.raw_event?.source_port || ctx.raw_event?.src_port || ctx.raw_event?.local_port || ctx.sourcePort || '';
        const destPort = alert.destPort || ctx.raw_event?.destination_port || ctx.raw_event?.dst_port || ctx.raw_event?.remote_port || ctx.destPort || '';
        const protocol = alert.protocol || ctx.raw_event?.protocol || ctx.protocol || '';

        return { sourceIp, destIp, sourcePort, destPort, protocol };
    };

    const { sourceIp, destIp, sourcePort, destPort, protocol } = getTechnicalMetadata();
    const rawEvidence = getRawEvidence();

    const tabs = [
        { id: 'overview', label: 'Incident Profile', icon: FileText },
        { id: 'technical', label: 'Technical Details', icon: Terminal },
        { id: 'timeline', label: 'Audit Timeline', icon: Clock },
        { id: 'actions', label: 'Action Center', icon: ShieldAlert },
    ];

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity animate-fade-in" onClick={onClose} />

            <motion.div 
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="relative w-full max-w-[560px] bg-bg-secondary border border-border-primary/50 rounded-2xl z-50 flex flex-col shadow-2xl overflow-hidden max-h-[85vh]"
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-border-primary/30 bg-bg-primary flex flex-col shrink-0">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 text-status-warning" />
                            <h2 className="text-sm font-bold text-brand-teal uppercase tracking-wider font-data">
                                Incident Details
                            </h2>
                        </div>
                        <button onClick={onClose} className="p-1 hover:bg-bg-hover text-text-tertiary hover:text-text-primary rounded-lg transition-colors cursor-pointer text-xs">✕</button>
                    </div>

                    <div className="mt-3.5 flex flex-col">
                        <span className="font-bold text-text-primary text-sm line-clamp-1">
                            {alert.title}
                        </span>
                        <div className="flex items-center gap-2.5 mt-2 text-[10px] font-bold text-text-tertiary uppercase tracking-wider select-none">
                            <span className={`px-2 py-0.5 rounded border leading-none ${getSeverityBadgeVariant(alert.severity)}`}>
                                {alert.severity}
                            </span>
                            <span>•</span>
                            <span className="font-mono">ID #{alert.id}</span>
                            <span>•</span>
                            <span className="text-text-secondary bg-bg-tertiary border border-border-medium px-1.5 py-0.5 rounded capitalize leading-none font-sans">
                                {alert.currentState.replace('_', ' ')}
                            </span>
                        </div>
                    </div>
                </div>

                {/* Tabs Bar */}
                <div className="px-5 bg-bg-primary border-b border-border-primary/20 flex gap-4 shrink-0 overflow-x-auto scrollbar-none">
                    {tabs.map(t => {
                        const active = activeTab === t.id;
                        return (
                            <button
                                key={t.id}
                                onClick={() => setActiveTab(t.id as any)}
                                className={`flex items-center gap-1.5 py-3 text-xs font-semibold relative cursor-pointer transition-colors ${active ? 'text-brand-teal' : 'text-text-tertiary hover:text-text-secondary'}`}
                            >
                                <t.icon className="w-3.5 h-3.5" />
                                {t.label}
                                {active && (
                                    <motion.div 
                                        layoutId="activeAlertModalTab"
                                        className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-sage"
                                    />
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Body Content */}
                <div className="flex-1 overflow-y-auto p-5 text-xs scrollbar-none">
                    {/* OVERVIEW TAB */}
                    {activeTab === 'overview' && (
                        <div className="space-y-4 animate-fade-in">
                            <div className="space-y-1.5">
                                <span className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Incident Narrative</span>
                                <MarkdownRenderer text={alert.description || 'No description meta-notes loaded for this incident.'} />
                            </div>

                            <hr className="border-border-primary/20" />

                            <div className="grid grid-cols-2 gap-4">
                                {[
                                    { label: 'Organization Site', value: alert.client?.name || 'VetraGuard Global' },
                                    { label: 'Source Hostname', value: alert.sensor?.hostname || 'Unknown Node', mono: true },
                                    { label: 'Alert Sensor ID', value: alert.sensor?.id ? `#${alert.sensor.id}` : 'N/A', mono: true },
                                    { label: 'Detected Time', value: formatDate(alert.detectedAt) }
                                ].map(item => (
                                    <div key={item.label} className="space-y-0.5">
                                        <span className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider">{item.label}</span>
                                        <p className={`text-text-secondary font-semibold ${item.mono ? 'font-mono text-[10px] text-text-primary' : ''}`}>
                                            {item.value}
                                        </p>
                                    </div>
                                ))}
                            </div>

                            {alert.signature && (
                                <>
                                    <hr className="border-border-primary/20" />
                                    <div className="space-y-1.5">
                                        <span className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Triggered Detection Rule</span>
                                        <div className="p-2.5 bg-bg-tertiary border border-border-primary/30 rounded-xl flex items-center gap-2.5 w-fit">
                                            <Shield className="w-4 h-4 text-brand-sage shrink-0" />
                                            <span className="font-semibold text-text-primary text-xs">{alert.signature.name}</span>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {/* TECHNICAL DETAILS TAB */}
                    {activeTab === 'technical' && (
                        <div className="space-y-4 animate-fade-in">
                            {/* Key Indicators badge bar */}
                            {(sourceIp || destIp || protocol) && (
                                <div className="flex flex-wrap gap-2.5 items-center bg-bg-tertiary border border-border-primary/30 p-3 rounded-xl">
                                    {sourceIp && (
                                        <div className="flex items-center gap-1.5 text-[10px] font-mono text-text-secondary">
                                            <span className="text-text-tertiary font-sans font-bold uppercase tracking-wider">Src:</span>
                                            <span className="text-text-primary font-bold">{sourceIp}{sourcePort ? `:${sourcePort}` : ''}</span>
                                        </div>
                                    )}
                                    {(sourceIp && destIp) && <ArrowRight className="w-3.5 h-3.5 text-text-tertiary shrink-0" />}
                                    {destIp && (
                                        <div className="flex items-center gap-1.5 text-[10px] font-mono text-text-secondary">
                                            <span className="text-text-tertiary font-sans font-bold uppercase tracking-wider">Dst:</span>
                                            <span className="text-text-primary font-bold">{destIp}{destPort ? `:${destPort}` : ''}</span>
                                        </div>
                                    )}
                                    {protocol && (
                                        <div className="ml-auto px-2 py-0.5 rounded bg-brand-teal text-white text-[9px] font-bold uppercase font-mono tracking-wider leading-none select-none">
                                            {protocol}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Raw Data evidence terminal */}
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between select-none">
                                    <span className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider flex items-center gap-1">
                                        <Terminal className="w-3.5 h-3.5 text-brand-sage" /> Raw Payload JSON Evidence
                                    </span>
                                    {rawEvidence && (
                                        <button 
                                            onClick={handleCopyEvidence}
                                            className="flex items-center gap-1 px-2 py-0.5 rounded hover:bg-bg-hover text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
                                        >
                                            {copied ? (
                                                <>
                                                    <Check className="w-3 h-3 text-status-success" />
                                                    <span className="text-[9px] font-bold uppercase tracking-wider text-status-success">Copied</span>
                                                </>
                                            ) : (
                                                <>
                                                    <Copy className="w-3 h-3 text-text-tertiary" />
                                                    <span className="text-[9px] font-bold uppercase tracking-wider">Copy Raw</span>
                                                </>
                                            )}
                                        </button>
                                    )}
                                </div>
                                <div className="relative">
                                    {rawEvidence ? (
                                        <pre className="bg-bg-primary border border-border-primary/40 rounded-xl p-4 text-[10px] text-text-primary overflow-x-auto font-mono leading-relaxed max-h-[300px] select-all scrollbar-thin">
                                            {rawEvidence}
                                        </pre>
                                    ) : (
                                        <div className="bg-bg-primary border border-border-primary/30 rounded-xl py-12 text-center text-text-tertiary font-mono text-[10px]">
                                            No raw event context recorded.
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* TIMELINE TAB */}
                    {activeTab === 'timeline' && (
                        <div className="space-y-4 py-2 animate-fade-in pl-2.5">
                            {[
                                { label: 'Incident Detected', date: alert.detectedAt, color: 'bg-status-critical', desc: 'Alert entry committed to system logs database' },
                                alert.acknowledgedAt && { label: 'Acknowledged', date: alert.acknowledgedAt, color: 'bg-status-warning', desc: 'Incident acknowledged by security administrator' },
                                alert.resolvedAt && { label: 'Resolved', date: alert.resolvedAt, color: 'bg-status-success', desc: 'Incident marked as resolved. ML weight adjusted' },
                            ].filter(Boolean).map((item: any, idx, arr) => (
                                <div key={item.label} className="relative pl-6 pb-4 last:pb-0">
                                    {idx !== arr.length - 1 && (
                                        <div className="absolute left-[3px] top-4 bottom-[-16px] w-px bg-border-primary/35" />
                                    )}
                                    <div className={`absolute left-0 top-1 w-2 h-2 ${item.color} rounded-full shadow-sm border border-bg-secondary shrink-0`} />
                                    <div className="space-y-0.5">
                                        <div className="flex items-center gap-2">
                                            <span className="font-bold text-text-primary text-xs leading-none">{item.label}</span>
                                            <span className="text-[10px] text-text-tertiary font-mono leading-none">{formatDate(item.date)}</span>
                                        </div>
                                        <p className="text-[10px] text-text-secondary pt-0.5">
                                            {item.desc}
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* ACTION CENTER TAB */}
                    {activeTab === 'actions' && (
                        <div className="space-y-4 animate-fade-in">
                            <div className="bg-bg-primary/45 border border-border-primary/30 p-4 rounded-xl space-y-3.5">
                                <div>
                                    <h4 className="font-bold text-text-primary text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                                        <Activity className="w-3.5 h-3.5 text-brand-sage" /> Access Mitigation Rules
                                    </h4>
                                    <p className="text-[10px] text-text-secondary leading-relaxed">
                                        Transition the current state of this incident. This metadata directly impacts the machine learning detection loops and false-positive filter structures.
                                    </p>
                                </div>
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => handleQuickAction('investigating')}
                                        disabled={updating || alert.currentState === 'investigating'}
                                        className={`flex-1 py-2 rounded-lg border font-bold text-[10px] transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer uppercase tracking-wider ${
                                            alert.currentState === 'investigating'
                                                ? 'bg-bg-tertiary text-text-secondary border-border-primary/40'
                                                : 'border-border-primary/50 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary'
                                        }`}
                                    >
                                        {actionLoading === 'investigating' ? 'Updating...' : 'Investigate'}
                                    </button>
                                    <button
                                        onClick={() => handleQuickAction('resolved')}
                                        disabled={updating || alert.currentState === 'resolved'}
                                        className={`flex-1 py-2 rounded-lg border font-bold text-[10px] transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer uppercase tracking-wider ${
                                            alert.currentState === 'resolved'
                                                ? 'bg-status-success/15 text-status-success border-status-success/35'
                                                : 'border-border-primary/50 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary'
                                        }`}
                                    >
                                        {actionLoading === 'resolved' ? 'Updating...' : 'Resolve'}
                                    </button>
                                    <button
                                        onClick={() => handleQuickAction('false_positive')}
                                        disabled={updating || alert.currentState === 'false_positive'}
                                        className={`flex-1 py-2 rounded-lg border font-bold text-[10px] transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer uppercase tracking-wider ${
                                            alert.currentState === 'false_positive'
                                                ? 'bg-status-warning/15 text-status-warning border-status-warning/35'
                                                : 'border-border-primary/50 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary'
                                        }`}
                                    >
                                        {actionLoading === 'false_positive' ? 'Updating...' : 'False Positive'}
                                    </button>
                                </div>
                            </div>

                            {/* Danger zone */}
                            <div className="border border-status-critical/30 bg-status-critical/5 rounded-xl p-4 space-y-3">
                                <div>
                                    <h4 className="font-bold text-status-critical text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                                        <Trash2 className="w-3.5 h-3.5" /> Purge Threat History
                                    </h4>
                                    <p className="text-[10px] text-text-secondary leading-relaxed">
                                        Permanently delete this alert from the database. This action skips standard resolution timelines and **cannot be undone**.
                                    </p>
                                </div>
                                <button
                                    onClick={handleDelete}
                                    disabled={updating || actionLoading !== ''}
                                    className="w-full py-2 rounded-lg border border-status-critical text-status-critical hover:bg-status-critical/10 font-bold transition-all text-center flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider text-[10px]"
                                >
                                    {actionLoading === 'delete' ? 'Purging Incident...' : 'Purge Alert Record'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-4 border-t border-border-primary/30 bg-bg-primary flex items-center justify-end gap-2 shrink-0 select-none">
                    <button 
                        type="button" 
                        onClick={onClose} 
                        className="px-4 py-2 border border-border-primary/50 text-text-secondary hover:text-text-primary bg-bg-secondary hover:bg-bg-tertiary transition-colors rounded-full font-bold cursor-pointer"
                    >
                        Close Details
                    </button>
                </div>
            </motion.div>
        </div>
    );
}
