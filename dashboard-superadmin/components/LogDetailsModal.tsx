'use client';

import { X, Terminal, Clock, Building2, Radio } from 'lucide-react';

interface LogDetailsModalProps {
    log: any | null;
    isOpen: boolean;
    onClose: () => void;
}

export function LogDetailsModal({ log, isOpen, onClose }: LogDetailsModalProps) {
    if (!isOpen || !log) return null;

    const formatDate = (date: string) => {
        if (!date) return 'N/A';
        return new Date(date).toLocaleString();
    };

    return (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={onClose}>
            <div
                className="relative w-full max-w-3xl max-h-[90vh] bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] flex flex-col shadow-2xl animate-fade-in overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-6 py-5 border-b border-border-subtle bg-bg-primary shrink-0">
                    <div className="flex justify-between items-start">
                        <div className="flex-1">
                            <div className="flex items-center gap-3 mb-2">
                                <Terminal className="w-5 h-5 text-brand-sage" />
                                <h2 className="text-xl font-bold text-text-primary">Log Details</h2>
                            </div>
                            <div className="flex items-center gap-3">
                                <span className="px-2.5 py-1 text-xs font-mono font-semibold bg-bg-tertiary border border-border-medium rounded text-text-secondary tracking-wide">
                                    {log.eventType}
                                </span>
                                <span className="text-xs font-mono text-text-tertiary border-l border-border-medium pl-3">ID #{log.id}</span>
                            </div>
                        </div>
                        <button onClick={onClose} className="p-2 -mr-2 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-full transition-colors cursor-pointer">
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                    {/* Metadata Grid */}
                    <div className="grid grid-cols-2 gap-4">
                        <div className="bg-bg-tertiary border border-border-medium rounded-[var(--radius-md)] p-3 flex items-start gap-3">
                            <Clock className="w-4 h-4 text-text-tertiary mt-0.5" />
                            <div>
                                <div className="text-[10px] text-text-tertiary uppercase tracking-wider font-semibold">Timestamp</div>
                                <div className="font-medium text-sm text-text-primary mt-0.5">{formatDate(log.timestamp)}</div>
                            </div>
                        </div>
                        <div className="bg-bg-tertiary border border-border-medium rounded-[var(--radius-md)] p-3 flex items-start gap-3">
                            <Building2 className="w-4 h-4 text-text-tertiary mt-0.5" />
                            <div>
                                <div className="text-[10px] text-text-tertiary uppercase tracking-wider font-semibold">Organization</div>
                                <div className="font-medium text-sm text-text-primary mt-0.5">{log.client?.name || 'System'}</div>
                            </div>
                        </div>
                        <div className="col-span-2 bg-bg-tertiary border border-border-medium rounded-[var(--radius-md)] p-3 flex items-start gap-3">
                            <Radio className="w-4 h-4 text-text-tertiary mt-0.5" />
                            <div>
                                <div className="text-[10px] text-text-tertiary uppercase tracking-wider font-semibold">Sensor Source</div>
                                <div className="font-mono text-xs text-text-secondary mt-1">{log.sensor?.hostname || 'N/A'}</div>
                            </div>
                        </div>
                    </div>

                    {/* Payload JSON */}
                    <div>
                        <h3 className="text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Payload Data</h3>
                        <div className="bg-bg-primary border border-border-medium rounded-[var(--radius-md)] overflow-hidden shadow-inner">
                            <pre className="p-4 text-[11px] text-text-secondary font-mono overflow-x-auto whitespace-pre-wrap leading-relaxed">
                                {JSON.stringify(log.payload, null, 2)}
                            </pre>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
