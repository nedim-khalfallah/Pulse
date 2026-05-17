'use client';

import { useState } from 'react';
import { Bell, Mail, MessageSquare, Smartphone, Check, AlertCircle, Save, SlidersHorizontal, Settings2 } from 'lucide-react';

interface NotificationChannel {
    id: string;
    name: string;
    description: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    enabled: boolean;
    config: Record<string, string>;
    colorClass: string;
}

export default function NotificationsPage() {
    const [channels, setChannels] = useState<NotificationChannel[]>([
        {
            id: 'email',
            name: 'Email Alerts',
            description: 'Receive critical alerts and system notifications via email',
            icon: Mail,
            enabled: true,
            config: { smtpHost: 'smtp.sendgrid.net', smtpPort: '587', fromEmail: 'alerts@vetraguard.com', toEmail: 'admin@company.com' },
            colorClass: 'text-brand-teal bg-brand-teal/10 border-brand-teal/20',
        },
        {
            id: 'slack',
            name: 'Slack Notifications',
            description: 'Post alerts to a Slack channel via webhook',
            icon: MessageSquare,
            enabled: false,
            config: { webhookUrl: 'https://hooks.slack.com/...', channel: '#security-alerts' },
            colorClass: 'text-brand-navy bg-brand-navy/10 border-brand-navy/20',
        },
        {
            id: 'sms',
            name: 'SMS Alerts',
            description: 'Send high-severity alerts via SMS (Twilio)',
            icon: Smartphone,
            enabled: false,
            config: { phoneNumber: '+1234567890' },
            colorClass: 'text-brand-sage bg-brand-sage/10 border-brand-sage/20',
        },
    ]);

    const [saved, setSaved] = useState(false);
    const [editId, setEditId] = useState<string | null>(null);

    const toggle = (id: string) => {
        setChannels(prev => prev.map(ch => ch.id === id ? { ...ch, enabled: !ch.enabled } : ch));
    };

    const updateConfig = (channelId: string, key: string, value: string) => {
        setChannels(prev => prev.map(ch =>
            ch.id === channelId ? { ...ch, config: { ...ch.config, [key]: value } } : ch
        ));
    };

    const handleSave = () => {
        // In a real impl, this would call an API to save notification settings
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
    };

    return (
        <div className="space-y-6 animate-fade-in relative">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
                        Notification Routing
                        <span className="text-xs font-semibold text-brand-teal bg-brand-teal/10 border border-brand-teal/20 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                            <Bell className="w-3.5 h-3.5" /> {channels.filter(c => c.enabled).length} Active
                        </span>
                    </h1>
                    <p className="text-text-tertiary text-sm mt-1">Configure delivery channels and routing rules for system alerts.</p>
                </div>
                <div className="flex items-center gap-3">
                    {saved && (
                        <span className="flex items-center gap-1.5 text-sm font-medium text-status-success bg-status-success/10 px-3 py-1.5 rounded-[var(--radius-md)] border border-status-success/20 animate-fade-in">
                            <Check className="w-4 h-4" /> Saved Successfully
                        </span>
                    )}
                    <button onClick={handleSave} className="btn btn-primary flex items-center gap-2">
                        <Save className="w-4 h-4" /> Save Configuration
                    </button>
                </div>
            </div>

            {/* Alert Thresholds */}
            <div className="card p-6 hover:-translate-y-1 hover:shadow-md transition-all duration-200">
                <div className="flex items-center gap-2 mb-6">
                    <SlidersHorizontal className="w-5 h-5 text-text-secondary" />
                    <h2 className="text-base font-bold text-text-primary">Global Thresholds</h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="space-y-2">
                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider">Minimum Severity</label>
                        <select className="w-full">
                            <option value="critical">Critical Only</option>
                            <option value="high">High & Above</option>
                            <option value="medium">Medium & Above</option>
                            <option value="low">All Alerts</option>
                        </select>
                        <p className="text-[10px] text-text-tertiary mt-1">Filters outbound notifications below this severity.</p>
                    </div>
                    <div className="space-y-2">
                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider">Throttling Limit</label>
                        <div className="relative">
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-text-tertiary">PER HOUR</span>
                            <input type="number" defaultValue={50} className="w-full pr-20" />
                        </div>
                        <p className="text-[10px] text-text-tertiary mt-1">Maximum alerts sent before aggregating.</p>
                    </div>
                    <div className="space-y-2">
                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider">Digest Frequency</label>
                        <select className="w-full" defaultValue="24">
                            <option value="12">Every 12 Hours</option>
                            <option value="24">Daily (24 Hours)</option>
                            <option value="168">Weekly</option>
                        </select>
                        <p className="text-[10px] text-text-tertiary mt-1">Schedule for the non-critical summary report.</p>
                    </div>
                </div>
            </div>

            {/* Notification Channels */}
            <div className="space-y-4">
                {channels.map(channel => {
                    const Icon = channel.icon;
                    const isEditing = editId === channel.id;
                    return (
                        <div key={channel.id} className="card p-6 hover:-translate-y-1 hover:shadow-md transition-all duration-200">
                            <div className="flex items-start justify-between">
                                <div className="flex items-center gap-4">
                                    <div className={`p-3 rounded-[var(--radius-lg)] border ${channel.colorClass}`}>
                                        <Icon size={22} />
                                    </div>
                                    <div>
                                        <h3 className="text-base font-bold text-text-primary">{channel.name}</h3>
                                        <p className="text-sm text-text-secondary mt-0.5">{channel.description}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-4">
                                    <button
                                        onClick={() => setEditId(isEditing ? null : channel.id)}
                                        className="text-sm font-semibold text-text-secondary hover:text-text-primary transition-colors flex items-center gap-1.5 cursor-pointer"
                                    >
                                        <Settings2 className="w-4 h-4" />
                                        {isEditing ? 'Close Settings' : 'Configure'}
                                    </button>
                                    <div className="w-px h-6 bg-border-subtle" />
                                    <button
                                        onClick={() => toggle(channel.id)}
                                        className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer border ${channel.enabled ? 'bg-brand-teal border-brand-teal' : 'bg-bg-tertiary border-border-medium'}`}
                                    >
                                        <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${channel.enabled ? 'translate-x-5' : 'translate-x-0'}`} />
                                    </button>
                                </div>
                            </div>

                            {isEditing && (
                                <div className="mt-6 pt-6 border-t border-border-subtle grid grid-cols-1 md:grid-cols-2 gap-6 animate-fade-in">
                                    {Object.entries(channel.config).map(([key, val]) => (
                                        <div key={key}>
                                            <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">
                                                {key.replace(/([A-Z])/g, ' $1').trim()}
                                            </label>
                                            <input
                                                type={key.toLowerCase().includes('password') || key.toLowerCase().includes('secret') ? 'password' : 'text'}
                                                value={val}
                                                onChange={(e) => updateConfig(channel.id, key, e.target.value)}
                                                className="w-full font-mono text-sm"
                                                placeholder={`Enter ${key}...`}
                                            />
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
