'use client';

import { useState } from 'react';
import { X, AlertTriangle, Clock, Shield, FileText, ShieldAlert } from 'lucide-react';

interface AlertDetailsModalProps {
    alert: any | null;
    isOpen: boolean;
    onClose: () => void;
    onUpdate: (alertId: number, updates: any) => Promise<void>;
    onDelete: (alertId: number) => Promise<void>;
}

export function AlertDetailsModal({ alert, isOpen, onClose, onUpdate, onDelete }: AlertDetailsModalProps) {
    const [activeTab, setActiveTab] = useState('overview');
    const [updating, setUpdating] = useState(false);

    if (!isOpen || !alert) return null;

    const handleQuickAction = async (action: string) => {
        setUpdating(true);
        try {
            const updates: any = { currentState: action };
            await onUpdate(alert.id, updates);
            alert.currentState = action;
        } catch (error) {
            console.error('Failed to perform action:', error);
        } finally {
            setUpdating(false);
        }
    };

    const handleDelete = async () => {
        if (!confirm('Are you sure you want to permanently delete this alert?')) return;
        setUpdating(true);
        try {
            await onDelete(alert.id);
            onClose();
        } catch (error) {
            console.error('Failed to delete alert:', error);
        } finally {
            setUpdating(false);
        }
    };

    const getSeverityBadge = (severity: string) => {
        switch (severity?.toLowerCase()) {
            case 'critical':
                return 'bg-status-critical/10 text-status-critical border-status-critical/20';
            case 'high':
                return 'bg-status-warning/10 text-status-warning border-status-warning/20';
            case 'medium':
                return 'bg-status-warning/10 text-status-warning border-status-warning/20';
            case 'low':
                return 'bg-status-success/10 text-status-success border-status-success/20';
            default:
                return 'bg-bg-tertiary text-text-secondary border-border-medium';
        }
    };

    const formatDate = (date: string) => {
        if (!date) return 'N/A';
        return new Date(date).toLocaleString();
    };

    const tabs = [
        { id: 'overview', label: 'Overview', icon: FileText },
        { id: 'technical', label: 'Technical Details', icon: Shield },
        { id: 'timeline', label: 'Timeline', icon: Clock },
        { id: 'actions', label: 'Action Center', icon: ShieldAlert },
    ];

    return (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={onClose}>
            <div
                className="relative w-full max-w-4xl max-h-[90vh] bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] z-50 flex flex-col shadow-2xl animate-fade-in overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-6 py-5 border-b border-border-subtle bg-bg-primary shrink-0">
                    <div className="flex justify-between items-start">
                        <div className="flex-1">
                            <div className="flex items-center gap-3 mb-2">
                                <AlertTriangle className="w-5 h-5 text-status-warning" />
                                <h2 className="text-xl font-bold text-text-primary">{alert.title}</h2>
                            </div>
                            <div className="flex items-center gap-3">
                                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${getSeverityBadge(alert.severity)}`}>
                                    {alert.severity}
                                </span>
                                <span className="text-xs font-mono text-text-tertiary border-l border-border-medium pl-3">ID #{alert.id}</span>
                                <span className="text-xs text-text-tertiary border-l border-border-medium pl-3 flex items-center gap-1.5">
                                    Status: <span className="text-text-primary font-medium px-1.5 py-0.5 bg-bg-tertiary border border-border-medium rounded capitalize tracking-wide">{alert.currentState.replace('_', ' ')}</span>
                                </span>
                            </div>
                        </div>
                        <button onClick={onClose} className="p-2 -mr-2 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-full transition-colors cursor-pointer">
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                    
                    {/* Tabs */}
                    <div className="flex gap-6 mt-6 border-b border-border-subtle">
                        {tabs.map(tab => {
                            const Icon = tab.icon;
                            return (
                                <button
                                    key={tab.id}
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`flex items-center gap-2 pb-3 px-1 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
                                        activeTab === tab.id
                                            ? 'border-text-primary text-text-primary'
                                            : 'border-transparent text-text-tertiary hover:text-text-secondary'
                                    }`}
                                >
                                    <Icon className="w-4 h-4" />
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6">
                    {activeTab === 'overview' && (
                        <div className="space-y-6">
                            <div>
                                <h3 className="text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Description</h3>
                                <p className="text-text-primary text-sm leading-relaxed">{alert.description || 'No description available'}</p>
                            </div>
                            
                            <hr className="border-border-subtle" />
                            
                            <div className="grid grid-cols-2 gap-6">
                                {[
                                    { label: 'Organisation', value: alert.client?.name || 'Unknown' },
                                    { label: 'Sensor', value: alert.sensor?.hostname || 'Unknown', mono: true },
                                    { label: 'Detected At', value: formatDate(alert.detectedAt) },
                                    { label: 'Current Status', value: alert.currentState.replace('_', ' '), capitalize: true },
                                ].map(item => (
                                    <div key={item.label}>
                                        <h3 className="text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1">{item.label}</h3>
                                        <p className={`text-text-primary text-sm ${item.mono ? 'font-mono text-[11px] bg-bg-tertiary px-2 py-1 rounded w-fit border border-border-medium tracking-wide' : ''} ${item.capitalize ? 'capitalize' : ''}`}>
                                            {item.value}
                                        </p>
                                    </div>
                                ))}
                            </div>
                            
                            {alert.signature && (
                                <>
                                    <hr className="border-border-subtle" />
                                    <div>
                                        <h3 className="text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Triggered Signature</h3>
                                        <div className="p-3 bg-bg-tertiary border border-border-medium rounded-[var(--radius-md)] flex items-center gap-3 w-fit">
                                            <Shield className="w-4 h-4 text-text-secondary" />
                                            <span className="text-sm font-medium text-text-primary">{alert.signature.name}</span>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {activeTab === 'technical' && (
                        <div className="space-y-6">
                            <div className="grid grid-cols-2 gap-6">
                                {[
                                    (alert.sourceIp || alert.context?.source_ip || alert.context?.sourceIp || alert.context?.raw_event?.src_ip || alert.context?.raw_event?.source_ip) && {
                                        label: 'Source IP',
                                        value: alert.sourceIp || alert.context?.source_ip || alert.context?.sourceIp || alert.context?.raw_event?.src_ip || alert.context?.raw_event?.source_ip
                                    },
                                    (alert.destIp || alert.context?.destination_ip || alert.context?.destIp || alert.context?.raw_event?.dst_ip || alert.context?.raw_event?.destination_ip) && {
                                        label: 'Destination IP',
                                        value: alert.destIp || alert.context?.destination_ip || alert.context?.destIp || alert.context?.raw_event?.dst_ip || alert.context?.raw_event?.destination_ip
                                    },
                                    (alert.sourcePort || alert.context?.raw_event?.source_port || alert.context?.raw_event?.src_port || alert.context?.raw_event?.local_port || alert.context?.sourcePort) && {
                                        label: 'Source Port',
                                        value: alert.sourcePort || alert.context?.raw_event?.source_port || alert.context?.raw_event?.src_port || alert.context?.raw_event?.local_port || alert.context?.sourcePort
                                    },
                                    (alert.destPort || alert.context?.raw_event?.destination_port || alert.context?.raw_event?.dst_port || alert.context?.raw_event?.remote_port || alert.context?.destPort) && {
                                        label: 'Destination Port',
                                        value: alert.destPort || alert.context?.raw_event?.destination_port || alert.context?.raw_event?.dst_port || alert.context?.raw_event?.remote_port || alert.context?.destPort
                                    },
                                    (alert.protocol || alert.context?.raw_event?.protocol || alert.context?.protocol) && {
                                        label: 'Protocol',
                                        value: (alert.protocol || alert.context?.raw_event?.protocol || alert.context?.protocol)?.toUpperCase()
                                    },
                                ].filter(Boolean).map((item: any) => (
                                    <div key={item.label}>
                                        <h3 className="text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1">{item.label}</h3>
                                        <p className="text-text-primary font-mono text-sm bg-bg-tertiary px-2 py-1 rounded w-fit border border-border-medium">{item.value}</p>
                                    </div>
                                ))}
                            </div>
                            {alert.rawData && (
                                <div>
                                    <h3 className="text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Raw Evidence</h3>
                                    <pre className="bg-bg-tertiary border border-border-medium p-4 rounded-[var(--radius-md)] text-[11px] text-text-secondary overflow-x-auto font-mono leading-relaxed shadow-inner">
                                        {alert.rawData}
                                    </pre>
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'timeline' && (
                        <div className="space-y-6 max-w-lg">
                            {[
                                { label: 'Alert Detected', date: alert.detectedAt, color: 'bg-status-warning' },
                                alert.acknowledgedAt && { label: 'Acknowledged', date: alert.acknowledgedAt, color: 'bg-text-secondary' },
                                alert.resolvedAt && { label: 'Resolved', date: alert.resolvedAt, color: 'bg-status-success' },
                            ].filter(Boolean).map((item: any, idx, arr) => (
                                <div key={item.label} className="relative pl-6">
                                    {idx !== arr.length - 1 && (
                                        <div className="absolute left-[5px] top-6 bottom-[-24px] w-px bg-border-medium" />
                                    )}
                                    <div className={`absolute left-0 top-1.5 w-2.5 h-2.5 ${item.color} rounded-full shadow-sm border border-bg-secondary`} />
                                    <div>
                                        <p className="text-text-primary text-sm font-medium">{item.label}</p>
                                        <p className="text-xs text-text-tertiary mt-0.5">{formatDate(item.date)}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {activeTab === 'actions' && (
                        <div className="space-y-6 max-w-2xl">
                            <div className="p-5 border border-border-strong rounded-[var(--radius-lg)] space-y-4">
                                <div>
                                    <h3 className="text-sm font-semibold text-text-primary">Update Investigation Status</h3>
                                    <p className="text-xs text-text-tertiary mt-1">
                                        Marking this alert correctly helps improve the machine learning pipeline and keeps the team informed.
                                    </p>
                                </div>
                                <div className="flex gap-3">
                                    <button
                                        onClick={() => handleQuickAction('investigating')}
                                        disabled={updating || alert.currentState === 'investigating'}
                                        className={`btn flex-1 justify-center ${alert.currentState === 'investigating' ? 'bg-bg-tertiary text-text-secondary border-border-medium' : 'btn-secondary'}`}
                                    >
                                        Investigating
                                    </button>
                                    <button
                                        onClick={() => handleQuickAction('resolved')}
                                        disabled={updating || alert.currentState === 'resolved'}
                                        className={`btn flex-1 justify-center ${alert.currentState === 'resolved' ? 'bg-status-success/10 text-status-success border-status-success/30' : 'btn-secondary'}`}
                                    >
                                        Resolved
                                    </button>
                                    <button
                                        onClick={() => handleQuickAction('false_positive')}
                                        disabled={updating || alert.currentState === 'false_positive'}
                                        className={`btn flex-1 justify-center ${alert.currentState === 'false_positive' ? 'bg-status-warning/10 text-status-warning border-status-warning/30' : 'btn-secondary'}`}
                                    >
                                        False Positive
                                    </button>
                                </div>
                            </div>

                            <div className="p-5 border border-status-critical/30 bg-status-critical/5 rounded-[var(--radius-lg)] space-y-4 mt-8">
                                <div>
                                    <h3 className="text-sm font-semibold text-status-critical">Delete Alert</h3>
                                    <p className="text-xs text-status-critical/80 mt-1">
                                        Permanently delete this alert from the database. This action bypasses the standard resolution workflow and <strong>cannot be undone</strong>.
                                    </p>
                                </div>
                                <button
                                    onClick={handleDelete}
                                    disabled={updating}
                                    className="btn btn-danger w-full justify-center"
                                >
                                    {updating ? 'Deleting...' : 'Delete Alert Record'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
