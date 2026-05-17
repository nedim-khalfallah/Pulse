'use client';

import { useState, useEffect } from 'react';
import { Settings, Save, Server, Shield, Database, Bell, RotateCcw, AlertTriangle } from 'lucide-react';
import { configService } from '@/lib/api-services';

export default function ConfigPage() {
    const [activeTab, setActiveTab] = useState('detection');
    const [saving, setSaving] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);

    // Config state
    const [config, setConfig] = useState({
        detection: {
            sensitivity: 'medium',
            autoBlock: true,
            blockDuration: 3600,
            minConfidence: 85
        },
        retention: {
            alertsDays: 90,
            telemetryDays: 30,
            logsDays: 180
        },
        system: {
            logLevel: 'info',
            maxBatchSize: 1000,
            apiRateLimit: 100
        },
        notifications: {
            emailEnabled: true,
            webhookEnabled: false,
            slackEnabled: false
        }
    });

    // Load config on mount
    useEffect(() => {
        loadConfig();
    }, []);

    const loadConfig = async () => {
        try {
            setLoading(true);
            setError(null);
            const data = await configService.getConfig();
            // Deep merge in case some keys are missing from backend to prevent UI crash
            setConfig(prev => ({
                detection: { ...prev.detection, ...(data?.detection || {}) },
                retention: { ...prev.retention, ...(data?.retention || {}) },
                system: { ...prev.system, ...(data?.system || {}) },
                notifications: { ...prev.notifications, ...(data?.notifications || {}) },
            }));
        } catch (err: any) {
            console.error('Failed to load config:', err);
            setError(err.response?.data?.message || 'Failed to load configuration');
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        try {
            setSaving(true);
            setError(null);
            setSuccessMessage(null);

            await configService.updateConfig(config);

            setSuccessMessage('Configuration saved successfully!');
            setTimeout(() => setSuccessMessage(null), 3000);
        } catch (err: any) {
            console.error('Failed to save config:', err);
            setError(err.response?.data?.message || 'Failed to save configuration');
        } finally {
            setSaving(false);
        }
    };

    const handleResetToDefaults = async () => {
        if (!confirm('Reset all configuration to factory defaults? This will overwrite your current settings.')) return;
        try {
            setSaving(true);
            setError(null);
            const defaults = await configService.getDefaults();
            setConfig(prev => ({
                detection: { ...prev.detection, ...(defaults?.detection || {}) },
                retention: { ...prev.retention, ...(defaults?.retention || {}) },
                system: { ...prev.system, ...(defaults?.system || {}) },
                notifications: { ...prev.notifications, ...(defaults?.notifications || {}) },
            }));
            await configService.updateConfig(defaults);
            setSuccessMessage('Configuration reset to defaults!');
            setTimeout(() => setSuccessMessage(null), 3000);
        } catch (err: any) {
            setError(err.response?.data?.message || 'Failed to reset configuration');
        } finally {
            setSaving(false);
        }
    };

    const tabs = [
        { id: 'detection', label: 'Detection Engine', icon: Shield },
        { id: 'retention', label: 'Data Retention', icon: Database },
        { id: 'system', label: 'System Settings', icon: Server },
        { id: 'notifications', label: 'Notifications', icon: Bell },
    ];

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center h-full pt-32 animate-fade-in">
                <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-brand-teal mb-4"></div>
                <div className="text-lg font-medium text-text-secondary">Loading system configuration...</div>
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-fade-in relative">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
                        System Configuration
                        <span className="text-xs font-semibold text-status-warning bg-status-warning/10 border border-status-warning/20 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                            <Settings className="w-3.5 h-3.5" /> Root Access
                        </span>
                    </h1>
                    <p className="text-text-tertiary text-sm mt-1">Manage global policies, retention limits, and core engine parameters.</p>
                </div>
                <div className="flex gap-3">
                    <button
                        onClick={handleResetToDefaults}
                        disabled={saving || loading}
                        className="btn btn-secondary flex items-center gap-2"
                    >
                        <RotateCcw className="w-4 h-4" />
                        Reset Defaults
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={saving || loading}
                        className="btn btn-primary flex items-center gap-2"
                    >
                        <Save className="w-4 h-4" />
                        {saving ? 'Saving...' : 'Save Configuration'}
                    </button>
                </div>
            </div>

            {/* Success Message */}
            {successMessage && (
                <div className="bg-status-success/10 border border-status-success/20 rounded-[var(--radius-md)] p-4 animate-fade-in">
                    <p className="text-status-success font-medium text-sm flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-status-success"></span>
                        {successMessage}
                    </p>
                </div>
            )}

            {/* Error Message */}
            {error && (
                <div className="bg-status-critical/10 border border-status-critical/20 rounded-[var(--radius-md)] p-4 animate-fade-in">
                    <p className="text-status-critical font-medium text-sm flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4" />
                        {error}
                    </p>
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
                {/* Settings Navigation */}
                <div className="col-span-1 md:col-span-3 sticky top-6">
                    <div className="card overflow-hidden p-2 shadow-sm">
                        <nav className="flex flex-col gap-1">
                            {tabs.map((tab) => {
                                const Icon = tab.icon;
                                const isActive = activeTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveTab(tab.id)}
                                        className={`flex items-center gap-3 px-4 py-3 rounded-[var(--radius-md)] text-sm font-medium transition-all ${
                                            isActive 
                                                ? 'bg-brand-navy text-white shadow-sm' 
                                                : 'text-text-secondary hover:bg-bg-tertiary hover:text-text-primary'
                                        }`}
                                    >
                                        <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-text-tertiary'}`} />
                                        <span>{tab.label}</span>
                                    </button>
                                );
                            })}
                        </nav>
                    </div>
                </div>

                {/* Settings Content */}
                <div className="col-span-1 md:col-span-9">
                    <div className="card p-8 min-h-[500px] shadow-sm">
                        
                        {/* TAB: DETECTION ENGINE */}
                        {activeTab === 'detection' && (
                            <div className="space-y-8 animate-fade-in">
                                <div>
                                    <h2 className="text-xl font-bold text-text-primary mb-2 flex items-center gap-3">
                                        <div className="p-2 rounded-lg bg-status-warning/10">
                                            <Shield className="w-5 h-5 text-status-warning" />
                                        </div>
                                        Detection Engine
                                    </h2>
                                    <p className="text-text-secondary text-sm">Configure IDS capabilities and automated response thresholds.</p>
                                </div>

                                <div className="space-y-8 max-w-2xl">
                                    <div className="space-y-2">
                                        <label className="text-sm font-semibold text-text-primary uppercase tracking-wider text-xs">Detection Sensitivity</label>
                                        <select
                                            value={config.detection.sensitivity}
                                            onChange={e => setConfig({ ...config, detection: { ...config.detection, sensitivity: e.target.value } })}
                                            className="w-full bg-bg-secondary border-border-medium focus:border-brand-teal focus:ring-brand-teal/20"
                                        >
                                            <option value="low">Low (Minimizes False Positives)</option>
                                            <option value="medium">Medium (Balanced)</option>
                                            <option value="high">High (Maximum Security)</option>
                                        </select>
                                        <p className="text-[10px] text-text-tertiary mt-1">Adjusts the aggressiveness of the anomaly detection heuristics.</p>
                                    </div>

                                    <div className="pt-6 border-t border-border-subtle space-y-4">
                                        <label className="flex items-start space-x-3 cursor-pointer group">
                                            <div className="flex items-center h-5 mt-0.5">
                                                <input
                                                    type="checkbox"
                                                    checked={config.detection.autoBlock}
                                                    onChange={e => setConfig({ ...config, detection: { ...config.detection, autoBlock: e.target.checked } })}
                                                    className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary transition-colors cursor-pointer"
                                                />
                                            </div>
                                            <div>
                                                <span className="text-text-primary font-bold group-hover:text-brand-teal transition-colors">Automatic Network Blocking</span>
                                                <p className="text-sm text-text-secondary mt-1">Instantly sever connections and block IPs exhibiting critical malicious behavior without waiting for analyst approval.</p>
                                            </div>
                                        </label>
                                    </div>

                                    {config.detection.autoBlock && (
                                        <div className="grid grid-cols-2 gap-6 pl-7 animate-fade-in bg-bg-tertiary/50 p-4 rounded-[var(--radius-lg)] border border-border-subtle">
                                            <div>
                                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Block Duration</label>
                                                <div className="relative">
                                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-text-tertiary">SECONDS</span>
                                                    <input
                                                        type="number"
                                                        value={config.detection.blockDuration}
                                                        onChange={e => setConfig({ ...config, detection: { ...config.detection, blockDuration: parseInt(e.target.value) || 0 } })}
                                                        className="w-full pr-20"
                                                    />
                                                </div>
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Min Confidence Threshold</label>
                                                <div className="relative">
                                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-text-tertiary">%</span>
                                                    <input
                                                        type="number"
                                                        max="100"
                                                        min="0"
                                                        value={config.detection.minConfidence}
                                                        onChange={e => setConfig({ ...config, detection: { ...config.detection, minConfidence: parseInt(e.target.value) || 0 } })}
                                                        className="w-full pr-8"
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* TAB: DATA RETENTION */}
                        {activeTab === 'retention' && (
                            <div className="space-y-8 animate-fade-in">
                                <div>
                                    <h2 className="text-xl font-bold text-text-primary mb-2 flex items-center gap-3">
                                        <div className="p-2 rounded-lg bg-brand-sage/10">
                                            <Database className="w-5 h-5 text-brand-sage" />
                                        </div>
                                        Data Retention Limits
                                    </h2>
                                    <p className="text-text-secondary text-sm">Manage the lifecycle policy for telemetry and security events.</p>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                    <div className="space-y-2">
                                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1">Alert Retention</label>
                                        <div className="relative">
                                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-text-tertiary">DAYS</span>
                                            <input
                                                type="number"
                                                value={config.retention.alertsDays}
                                                onChange={e => setConfig({ ...config, retention: { ...config.retention, alertsDays: parseInt(e.target.value) || 0 } })}
                                                className="w-full pr-14"
                                            />
                                        </div>
                                        <p className="text-[10px] text-text-tertiary mt-1">High-priority security alerts.</p>
                                    </div>
                                    <div className="space-y-2">
                                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1">Raw Telemetry</label>
                                        <div className="relative">
                                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-text-tertiary">DAYS</span>
                                            <input
                                                type="number"
                                                value={config.retention.telemetryDays}
                                                onChange={e => setConfig({ ...config, retention: { ...config.retention, telemetryDays: parseInt(e.target.value) || 0 } })}
                                                className="w-full pr-14"
                                            />
                                        </div>
                                        <p className="text-[10px] text-text-tertiary mt-1">Raw JSON payloads from sensors.</p>
                                    </div>
                                    <div className="space-y-2">
                                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1">System Logs</label>
                                        <div className="relative">
                                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-text-tertiary">DAYS</span>
                                            <input
                                                type="number"
                                                value={config.retention.logsDays}
                                                onChange={e => setConfig({ ...config, retention: { ...config.retention, logsDays: parseInt(e.target.value) || 0 } })}
                                                className="w-full pr-14"
                                            />
                                        </div>
                                        <p className="text-[10px] text-text-tertiary mt-1">Internal backend logs.</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* TAB: SYSTEM SETTINGS */}
                        {activeTab === 'system' && (
                            <div className="space-y-8 animate-fade-in">
                                <div>
                                    <h2 className="text-xl font-bold text-text-primary mb-2 flex items-center gap-3">
                                        <div className="p-2 rounded-lg bg-brand-navy/10">
                                            <Server className="w-5 h-5 text-brand-navy" />
                                        </div>
                                        System Settings
                                    </h2>
                                    <p className="text-text-secondary text-sm">Manage core platform behavior, API limits, and debugging.</p>
                                </div>
                                <div className="grid grid-cols-1 gap-6 max-w-xl">
                                    <div className="space-y-2">
                                        <label className="text-xs font-semibold text-text-primary uppercase tracking-wider">System Log Level</label>
                                        <select
                                            value={config.system.logLevel}
                                            onChange={e => setConfig({ ...config, system: { ...config.system, logLevel: e.target.value } })}
                                            className="w-full bg-bg-secondary border-border-medium"
                                        >
                                            <option value="debug">Debug (Verbose Diagnostics)</option>
                                            <option value="info">Info (Standard Operation)</option>
                                            <option value="warn">Warnings Only</option>
                                            <option value="error">Errors Only</option>
                                        </select>
                                    </div>
                                    <div className="grid grid-cols-2 gap-6 pt-4 border-t border-border-subtle">
                                        <div className="space-y-2">
                                            <label className="text-xs font-semibold text-text-primary uppercase tracking-wider">Max Batch Size</label>
                                            <div className="relative">
                                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-text-tertiary">EVENTS</span>
                                                <input
                                                    type="number"
                                                    value={config.system.maxBatchSize}
                                                    onChange={e => setConfig({ ...config, system: { ...config.system, maxBatchSize: parseInt(e.target.value) || 0 } })}
                                                    className="w-full pr-16"
                                                />
                                            </div>
                                            <p className="text-[10px] text-text-tertiary mt-1">Max payloads per ingestion cycle.</p>
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-semibold text-text-primary uppercase tracking-wider">API Rate Limit</label>
                                            <div className="relative">
                                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-text-tertiary">REQ/MIN</span>
                                                <input
                                                    type="number"
                                                    value={config.system.apiRateLimit}
                                                    onChange={e => setConfig({ ...config, system: { ...config.system, apiRateLimit: parseInt(e.target.value) || 0 } })}
                                                    className="w-full pr-20"
                                                />
                                            </div>
                                            <p className="text-[10px] text-text-tertiary mt-1">Client API throttling threshold.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* TAB: NOTIFICATIONS */}
                        {activeTab === 'notifications' && (
                            <div className="space-y-8 animate-fade-in">
                                <div>
                                    <h2 className="text-xl font-bold text-text-primary mb-2 flex items-center gap-3">
                                        <div className="p-2 rounded-lg bg-brand-teal/10">
                                            <Bell className="w-5 h-5 text-brand-teal" />
                                        </div>
                                        Global Notification Toggles
                                    </h2>
                                    <p className="text-text-secondary text-sm">Master switches for outbound communication channels. These override client-level settings.</p>
                                </div>
                                <div className="space-y-4 max-w-xl">
                                    {[
                                        { id: 'emailEnabled', label: 'Email Outbound Traffic', desc: 'Allow the system to dispatch emails via configured SMTP servers.' },
                                        { id: 'webhookEnabled', label: 'Webhook Integrations', desc: 'Allow HTTP POST payloads to external integration endpoints.' },
                                        { id: 'slackEnabled', label: 'Slack Delivery', desc: 'Allow direct messaging to Slack channels.' }
                                    ].map(setting => (
                                        <div key={setting.id} className="flex items-center justify-between p-4 border border-border-subtle rounded-[var(--radius-md)] bg-bg-secondary hover:border-border-medium transition-colors">
                                            <div>
                                                <h3 className="font-bold text-sm text-text-primary">{setting.label}</h3>
                                                <p className="text-xs text-text-secondary mt-0.5">{setting.desc}</p>
                                            </div>
                                            <button
                                                onClick={() => setConfig({ ...config, notifications: { ...config.notifications, [setting.id]: !(config.notifications as any)[setting.id] } })}
                                                className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer border ${(config.notifications as any)[setting.id] ? 'bg-brand-teal border-brand-teal' : 'bg-bg-tertiary border-border-medium'}`}
                                            >
                                                <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${(config.notifications as any)[setting.id] ? 'translate-x-5' : 'translate-x-0 shadow-sm'}`} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                    </div>
                </div>
            </div>
        </div>
    );
}
