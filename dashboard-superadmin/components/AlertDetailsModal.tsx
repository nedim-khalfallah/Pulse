'use client';

import { useState } from 'react';
import { X, AlertTriangle, Clock, Shield, FileText } from 'lucide-react';

interface AlertDetailsModalProps {
    alert: any | null;
    isOpen: boolean;
    onClose: () => void;
    onUpdate: (alertId: number, updates: any) => Promise<void>;
}

export function AlertDetailsModal({ alert, isOpen, onClose, onUpdate }: AlertDetailsModalProps) {
    const [activeTab, setActiveTab] = useState('overview');
    const [updating, setUpdating] = useState(false);
    const [status, setStatus] = useState('');

    if (!isOpen || !alert) return null;

    const handleStatusChange = async () => {
        if (!status) return;
        setUpdating(true);
        try {
            await onUpdate(alert.id, { currentState: status });
            alert.currentState = status;
        } catch (error) {
            console.error('Failed to update alert:', error);
        } finally {
            setUpdating(false);
            setStatus('');
        }
    };

    const handleQuickAction = async (action: string) => {
        setUpdating(true);
        try {
            const updates: any = {};
            switch (action) {
                case 'false_positive': updates.currentState = 'false_positive'; break;
                case 'resolved': updates.currentState = 'resolved'; break;
                case 'investigating': updates.currentState = 'investigating'; break;
            }
            await onUpdate(alert.id, updates);
            alert.currentState = updates.currentState;
        } catch (error) {
            console.error('Failed to perform action:', error);
        } finally {
            setUpdating(false);
        }
    };

    const getSeverityBadge = (severity: string) => {
        const s = severity?.toLowerCase();
        if (s === 'critical') return 'bg-bg-elevated text-text-primary border-border-strong font-bold';
        if (s === 'high') return 'bg-bg-tertiary text-text-primary border-border-medium';
        return 'bg-bg-secondary text-text-secondary border-border-subtle';
    };

    const formatDate = (date: string) => {
        if (!date) return 'N/A';
        return new Date(date).toLocaleString();
    };

    const tabs = [
        { id: 'overview', label: 'Overview', icon: FileText },
        { id: 'technical', label: 'Technical Details', icon: Shield },
        { id: 'timeline', label: 'Timeline', icon: Clock },
    ];

    return (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50" onClick={onClose}>
            <div
                className="bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col shadow-[var(--shadow-lg)]"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-6 py-4 border-b border-border-subtle">
                    <div className="flex justify-between items-start">
                        <div className="flex-1">
                            <div className="flex items-center gap-3 mb-2">
                                <AlertTriangle className="w-5 h-5 text-text-tertiary" />
                                <h2 className="text-lg font-bold text-text-primary">{alert.title}</h2>
                            </div>
                            <div className="flex items-center gap-3">
                                <span className={`px-2 py-0.5 rounded text-xs font-semibold border ${getSeverityBadge(alert.severity)}`}>
                                    {alert.severity}
                                </span>
                                <span className="text-xs text-text-tertiary">ID: #{alert.id}</span>
                                <span className="text-xs text-text-tertiary">
                                    Status: <span className="text-text-primary font-medium">{alert.currentState}</span>
                                </span>
                            </div>
                        </div>
                        <button onClick={onClose} className="text-text-tertiary hover:text-text-primary transition-colors cursor-pointer">
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* Tabs */}
                <div className="border-b border-border-subtle px-6">
                    <div className="flex gap-1">
                        {tabs.map(tab => {
                            const Icon = tab.icon;
                            return (
                                <button
                                    key={tab.id}
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`flex items-center gap-2 px-4 py-3 border-b-2 text-sm transition-colors cursor-pointer ${activeTab === tab.id
                                        ? 'border-text-primary text-text-primary'
                                        : 'border-transparent text-text-tertiary hover:text-text-primary'
                                        }`}
                                >
                                    <Icon className="w-3.5 h-3.5" />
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
                                <p className="text-text-primary text-sm">{alert.description || 'No description available'}</p>
                            </div>
                            <div className="grid grid-cols-2 gap-6">
                                {[
                                    { label: 'Organisation', value: alert.client?.name || 'Unknown' },
                                    { label: 'Sensor', value: alert.sensor?.hostname || 'Unknown', mono: true },
                                    { label: 'Detected At', value: formatDate(alert.detectedAt) },
                                    { label: 'Current Status', value: alert.currentState, capitalize: true },
                                ].map(item => (
                                    <div key={item.label}>
                                        <h3 className="text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1">{item.label}</h3>
                                        <p className={`text-text-primary text-sm ${item.mono ? 'font-mono' : ''} ${item.capitalize ? 'capitalize' : ''}`}>{item.value}</p>
                                    </div>
                                ))}
                            </div>
                            {alert.signature && (
                                <div>
                                    <h3 className="text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1">Signature</h3>
                                    <p className="text-text-primary text-sm">{alert.signature.name}</p>
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'technical' && (
                        <div className="space-y-6">
                            <div className="grid grid-cols-2 gap-6">
                                {[
                                    alert.sourceIp && { label: 'Source IP', value: alert.sourceIp },
                                    alert.destIp && { label: 'Destination IP', value: alert.destIp },
                                    alert.sourcePort && { label: 'Source Port', value: alert.sourcePort },
                                    alert.destPort && { label: 'Destination Port', value: alert.destPort },
                                    alert.protocol && { label: 'Protocol', value: alert.protocol?.toUpperCase() },
                                ].filter(Boolean).map((item: any) => (
                                    <div key={item.label}>
                                        <h3 className="text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1">{item.label}</h3>
                                        <p className="text-text-primary font-mono text-sm">{item.value}</p>
                                    </div>
                                ))}
                            </div>
                            {alert.rawData && (
                                <div>
                                    <h3 className="text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Raw Evidence</h3>
                                    <pre className="bg-bg-tertiary border border-border-subtle p-4 rounded-[var(--radius-md)] text-xs text-text-secondary overflow-x-auto font-mono">
                                        {alert.rawData}
                                    </pre>
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'timeline' && (
                        <div className="space-y-4">
                            {[
                                { label: 'Alert Detected', date: alert.detectedAt },
                                alert.acknowledgedAt && { label: 'Acknowledged', date: alert.acknowledgedAt },
                                alert.resolvedAt && { label: 'Resolved', date: alert.resolvedAt },
                            ].filter(Boolean).map((item: any) => (
                                <div key={item.label} className="flex items-start gap-4">
                                    <div className="w-1.5 h-1.5 bg-text-tertiary rounded-full mt-2 shrink-0" />
                                    <div>
                                        <p className="text-text-primary text-sm font-medium">{item.label}</p>
                                        <p className="text-xs text-text-tertiary">{formatDate(item.date)}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Actions Footer */}
                <div className="px-6 py-4 border-t border-border-subtle bg-bg-primary">
                    <div className="flex items-center gap-3">
                        <select
                            value={status}
                            onChange={(e) => setStatus(e.target.value)}
                            className="flex-1"
                            disabled={updating}
                        >
                            <option value="">Change Status…</option>
                            <option value="investigating">Investigating</option>
                            <option value="resolved">Resolved</option>
                            <option value="false_positive">False Positive</option>
                        </select>
                        <button onClick={handleStatusChange} disabled={!status || updating} className="btn btn-primary disabled:opacity-40">
                            {updating ? 'Updating…' : 'Update'}
                        </button>
                        <button onClick={onClose} className="btn btn-secondary">Close</button>
                    </div>
                    <div className="flex gap-2 mt-3">
                        {['investigating', 'resolved', 'false_positive'].map(action => (
                            <button
                                key={action}
                                onClick={() => handleQuickAction(action)}
                                disabled={updating}
                                className="btn btn-secondary text-xs disabled:opacity-40"
                            >
                                Mark as {action.replace('_', ' ')}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
