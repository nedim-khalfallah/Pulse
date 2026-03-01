'use client';

import { useState } from 'react';
import { Bell, Mail, MessageSquare, Smartphone, Check, AlertCircle } from 'lucide-react';

interface NotificationChannel {
    id: string;
    name: string;
    description: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    enabled: boolean;
    config: Record<string, string>;
}

export default function NotificationsPage() {
    const [channels, setChannels] = useState<NotificationChannel[]>([
        {
            id: 'email',
            name: 'Email Alerts',
            description: 'Receive critical alerts and system notifications via email',
            icon: Mail,
            enabled: true,
            config: { smtpHost: '', smtpPort: '587', fromEmail: '', toEmail: '' },
        },
        {
            id: 'slack',
            name: 'Slack Notifications',
            description: 'Post alerts to a Slack channel via webhook',
            icon: MessageSquare,
            enabled: false,
            config: { webhookUrl: '', channel: '#alerts' },
        },
        {
            id: 'sms',
            name: 'SMS Alerts',
            description: 'Send high-severity alerts via SMS',
            icon: Smartphone,
            enabled: false,
            config: { phoneNumber: '' },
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
        <div className="space-y-6">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-text-primary">Notification Settings</h1>
                    <p className="text-text-secondary mt-1">Configure how and where system alerts are delivered</p>
                </div>
                <div className="flex items-center gap-3">
                    {saved && (
                        <span className="flex items-center gap-1.5 text-sm text-green-400">
                            <Check size={16} /> Saved
                        </span>
                    )}
                    <button onClick={handleSave} className="btn btn-primary">Save Settings</button>
                </div>
            </div>

            {/* Alert Thresholds */}
            <div className="card p-6">
                <h2 className="text-lg font-bold text-text-primary mb-4">Alert Thresholds</h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {[
                        { label: 'Critical Alert Threshold', hint: 'Notify immediately', value: 'critical' },
                        { label: 'High Alert Threshold', hint: 'Notify within 5 min', value: 'high' },
                        { label: 'Digest Frequency', hint: 'Send summary every N hours', value: '24' },
                    ].map(item => (
                        <div key={item.label} className="space-y-2">
                            <label className="block text-sm font-medium text-text-secondary">{item.label}</label>
                            <input
                                type="text"
                                defaultValue={item.value}
                                className="w-full bg-bg-tertiary border border-border-medium rounded-[var(--radius-md)] px-3 py-2 text-sm text-text-primary"
                            />
                            <p className="text-xs text-text-tertiary">{item.hint}</p>
                        </div>
                    ))}
                </div>
            </div>

            {/* Notification Channels */}
            <div className="space-y-4">
                {channels.map(channel => {
                    const Icon = channel.icon;
                    const isEditing = editId === channel.id;
                    return (
                        <div key={channel.id} className="card p-6">
                            <div className="flex items-start justify-between">
                                <div className="flex items-center gap-4">
                                    <div className="p-3 rounded-[var(--radius-md)] bg-bg-tertiary">
                                        <Icon size={22} className="text-text-secondary" />
                                    </div>
                                    <div>
                                        <h3 className="font-semibold text-text-primary">{channel.name}</h3>
                                        <p className="text-sm text-text-secondary">{channel.description}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-3">
                                    <button
                                        onClick={() => setEditId(isEditing ? null : channel.id)}
                                        className="btn btn-secondary text-sm"
                                    >
                                        {isEditing ? 'Close' : 'Configure'}
                                    </button>
                                    <button
                                        onClick={() => toggle(channel.id)}
                                        className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${channel.enabled ? 'bg-text-primary' : 'bg-bg-tertiary border border-border-medium'}`}
                                    >
                                        <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-bg-primary transition-transform ${channel.enabled ? 'translate-x-5' : 'translate-x-0'}`} />
                                    </button>
                                </div>
                            </div>

                            {isEditing && (
                                <div className="mt-4 pt-4 border-t border-border-subtle grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {Object.entries(channel.config).map(([key, val]) => (
                                        <div key={key}>
                                            <label className="block text-xs font-medium text-text-tertiary mb-1 capitalize">
                                                {key.replace(/([A-Z])/g, ' $1').trim()}
                                            </label>
                                            <input
                                                type="text"
                                                value={val}
                                                onChange={(e) => updateConfig(channel.id, key, e.target.value)}
                                                className="w-full bg-bg-tertiary border border-border-medium rounded-[var(--radius-md)] px-3 py-2 text-sm text-text-primary"
                                                placeholder={key}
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
