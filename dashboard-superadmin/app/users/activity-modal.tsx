'use client';

import { X, Activity, CheckCircle, AlertTriangle, XCircle, Clock } from 'lucide-react';

interface ActivityItem {
    id: number;
    action: string;
    details: string;
    timestamp: string;
    type: 'success' | 'warning' | 'error' | 'info';
}

interface ActivityModalProps {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    targetName: string;
}

// Placeholder data - in real app, fetch this
const MOCK_ACTIVITY: ActivityItem[] = [
    { id: 1, action: 'Login', details: 'Successful login from IP 192.168.1.1', timestamp: '2026-01-24T18:30:00', type: 'success' },
    { id: 2, action: 'Update Profile', details: 'Updated full name', timestamp: '2026-01-24T14:20:00', type: 'info' },
    { id: 3, action: 'Failed Login', details: 'Invalid password attempt', timestamp: '2026-01-23T09:15:00', type: 'warning' },
    { id: 4, action: 'API Key Created', details: 'Generated new sensor API key', timestamp: '2026-01-22T11:00:00', type: 'success' },
    { id: 5, action: 'Sensor Deleted', details: 'Removed sensor "Office Main"', timestamp: '2026-01-20T16:45:00', type: 'error' },
];

export default function ActivityModal({ isOpen, onClose, title, targetName }: ActivityModalProps) {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in">
            <div className="bg-bg-secondary w-full max-w-lg rounded-2xl border border-border-medium shadow-2xl p-6 relative h-[600px] flex flex-col" onClick={e => e.stopPropagation()}>
                <button
                    onClick={onClose}
                    className="absolute top-4 right-4 p-2 hover:bg-bg-tertiary rounded-full transition-colors text-text-secondary"
                >
                    <X className="w-5 h-5" />
                </button>

                <div className="mb-4">
                    <h2 className="text-xl font-bold text-text-primary flex items-center gap-2">
                        <Activity className="w-6 h-6 text-primary" />
                        {title}
                    </h2>
                    <p className="text-sm text-text-tertiary mt-1">
                        Recent activity log for <span className="text-text-primary font-medium">{targetName}</span>
                    </p>
                </div>

                <div className="flex-1 overflow-y-auto space-y-4 pr-2">
                    {MOCK_ACTIVITY.map(item => (
                        <div key={item.id} className="flex gap-3 p-3 rounded-lg bg-bg-tertiary/50 border border-border-subtle hover:bg-bg-tertiary transition-colors">
                            <div className="mt-1">
                                {item.type === 'success' && <CheckCircle className="w-5 h-5 text-status-success" />}
                                {item.type === 'warning' && <AlertTriangle className="w-5 h-5 text-status-warning" />}
                                {item.type === 'error' && <XCircle className="w-5 h-5 text-status-critical" />}
                                {item.type === 'info' && <Clock className="w-5 h-5 text-primary" />}
                            </div>
                            <div>
                                <div className="font-medium text-text-primary">{item.action}</div>
                                <div className="text-sm text-text-secondary">{item.details}</div>
                                <div className="text-xs text-text-tertiary mt-1">
                                    {new Date(item.timestamp).toLocaleString()}
                                </div>
                            </div>
                        </div>
                    ))}

                    <div className="text-center text-xs text-text-tertiary pt-4">
                        End of recent history
                    </div>
                </div>
            </div>
        </div>
    );
}
