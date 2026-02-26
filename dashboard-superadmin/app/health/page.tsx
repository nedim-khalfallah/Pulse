'use client';

import { useEffect, useState } from 'react';
import { Activity, Database, Server, Cpu, CheckCircle, AlertCircle, Clock, RefreshCw, Wifi, Shield } from 'lucide-react';
import { healthService } from '@/lib/api-services';

export default function HealthPage() {
    const [healthData, setHealthData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
    const [refreshing, setRefreshing] = useState(false);

    useEffect(() => {
        fetchHealthData();
        const interval = setInterval(() => {
            fetchHealthData(true);
        }, 30000); // Auto-refresh every 30 seconds

        return () => clearInterval(interval);
    }, []);

    const fetchHealthData = async (silent = false) => {
        if (!silent) setLoading(true);
        setRefreshing(true);
        try {
            const data = await healthService.getHealth();
            setHealthData(data);
            setLastUpdate(new Date());
        } catch (error) {
            console.error('Failed to fetch health data:', error);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const getStatusColor = (status: string) => {
        switch (status?.toLowerCase()) {
            case 'healthy':
            case 'running':
            case 'connected':
            case 'ok':
            case 'up':
                return 'success';
            case 'degraded':
            case 'warning':
                return 'warning';
            case 'disconnected':
            case 'error':
            case 'down':
                return 'error';
            default:
                return 'neutral';
        }
    };

    const getStatusBadgeClass = (status: string) => {
        const color = getStatusColor(status);
        switch (color) {
            case 'success':
                return 'bg-status-success/10 text-status-success border-status-success/20';
            case 'warning':
                return 'bg-status-warning/10 text-status-warning border-status-warning/20';
            case 'error':
                return 'bg-status-critical/10 text-status-critical border-status-critical/20';
            default:
                return 'bg-bg-tertiary text-text-secondary border-border-medium';
        }
    };

    const getStatusIcon = (status: string) => {
        const color = getStatusColor(status);
        if (color === 'success') return <CheckCircle className="w-5 h-5 text-status-success" />;
        if (color === 'error') return <AlertCircle className="w-5 h-5 text-status-critical" />;
        return <Activity className="w-5 h-5 text-status-warning" />;
    };

    const getOverallStatusBanner = (status: string) => {
        const color = getStatusColor(status);
        switch (color) {
            case 'success':
                return 'bg-status-success/5 border-status-success/20';
            case 'warning':
                return 'bg-status-warning/5 border-status-warning/20';
            case 'error':
                return 'bg-status-critical/5 border-status-critical/20';
            default:
                return 'bg-bg-elevated border-border-medium';
        }
    };

    if (loading && !healthData) {
        return (
            <div className="flex items-center justify-center h-full">
                <div className="text-lg text-text-secondary animate-pulse">Loading health data...</div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-text-primary">Platform Health</h1>
                    <p className="text-text-secondary mt-1">Real-time system monitoring and service status</p>
                </div>
                <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2 text-sm text-text-tertiary">
                        <Clock className="w-4 h-4" />
                        Last updated: {lastUpdate.toLocaleTimeString()}
                    </div>
                    <button
                        onClick={() => fetchHealthData(false)}
                        disabled={refreshing}
                        className="btn btn-secondary flex items-center gap-2"
                    >
                        <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                        {refreshing ? 'Refreshing...' : 'Refresh'}
                    </button>
                </div>
            </div>

            {/* Overall Status Banner */}
            <div className={`card p-6 flex items-center justify-between border ${getOverallStatusBanner(healthData?.status)}`}>
                <div className="flex items-center gap-4">
                    <div className={`p-3 rounded-full ${getStatusColor(healthData?.status) === 'success'
                            ? 'bg-status-success/10'
                            : getStatusColor(healthData?.status) === 'error'
                                ? 'bg-status-critical/10'
                                : 'bg-status-warning/10'
                        }`}>
                        {getStatusIcon(healthData?.status)}
                    </div>
                    <div>
                        <p className="text-sm text-text-secondary font-medium">Overall Platform Status</p>
                        <p className={`text-2xl font-bold mt-0.5 ${getStatusColor(healthData?.status) === 'success'
                                ? 'text-status-success'
                                : getStatusColor(healthData?.status) === 'error'
                                    ? 'text-status-critical'
                                    : 'text-status-warning'
                            }`}>
                            {healthData?.status?.toUpperCase() || 'UNKNOWN'}
                        </p>
                    </div>
                </div>
                {healthData?.uptime && (
                    <div className="text-right">
                        <p className="text-sm text-text-secondary">Uptime</p>
                        <p className="text-lg font-bold text-text-primary">{healthData.uptime.formatted || healthData.uptime || 'N/A'}</p>
                    </div>
                )}
            </div>

            {/* Services Grid */}
            <div>
                <h2 className="text-lg font-bold text-text-primary mb-4">Service Health</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                    {/* API Service */}
                    <div className="card p-5 space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2 bg-bg-tertiary rounded-lg">
                                <Server className="w-5 h-5 text-text-primary" />
                            </div>
                            <h3 className="font-bold text-text-primary">API Service</h3>
                        </div>
                        <div className="space-y-3">
                            <div className="flex justify-between items-center">
                                <span className="text-sm text-text-secondary">Status</span>
                                <span className={`px-2 py-0.5 text-xs font-semibold rounded-full border ${getStatusBadgeClass(healthData?.services?.api?.status)}`}>
                                    {healthData?.services?.api?.status || 'Unknown'}
                                </span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-sm text-text-secondary">Version</span>
                                <span className="text-sm font-mono text-text-primary">{healthData?.services?.api?.version || healthData?.version || 'N/A'}</span>
                            </div>
                        </div>
                    </div>

                    {/* Database */}
                    <div className="card p-5 space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2 bg-bg-tertiary rounded-lg">
                                <Database className="w-5 h-5 text-text-primary" />
                            </div>
                            <h3 className="font-bold text-text-primary">Database</h3>
                        </div>
                        <div className="space-y-3">
                            <div className="flex justify-between items-center">
                                <span className="text-sm text-text-secondary">Status</span>
                                <span className={`px-2 py-0.5 text-xs font-semibold rounded-full border ${getStatusBadgeClass(healthData?.services?.database?.status)}`}>
                                    {healthData?.services?.database?.status || 'Unknown'}
                                </span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-sm text-text-secondary">Type</span>
                                <span className="text-sm font-mono text-text-primary">{healthData?.services?.database?.type || 'PostgreSQL'}</span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-sm text-text-secondary">Latency</span>
                                <span className="text-sm font-mono text-text-primary">{healthData?.services?.database?.latency || 'N/A'}</span>
                            </div>
                        </div>
                    </div>

                    {/* MQTT Broker */}
                    <div className="card p-5 space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2 bg-bg-tertiary rounded-lg">
                                <Wifi className="w-5 h-5 text-text-primary" />
                            </div>
                            <h3 className="font-bold text-text-primary">MQTT Broker</h3>
                        </div>
                        <div className="space-y-3">
                            <div className="flex justify-between items-center">
                                <span className="text-sm text-text-secondary">Status</span>
                                <span className={`px-2 py-0.5 text-xs font-semibold rounded-full border ${getStatusBadgeClass(healthData?.services?.mqtt?.status)}`}>
                                    {healthData?.services?.mqtt?.status || 'Unknown'}
                                </span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-sm text-text-secondary">Connected</span>
                                <span className="text-sm font-mono text-text-primary">{healthData?.services?.mqtt?.connected ? 'Yes' : 'N/A'}</span>
                            </div>
                        </div>
                    </div>

                    {/* Detection Engine */}
                    <div className="card p-5 space-y-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2 bg-bg-tertiary rounded-lg">
                                <Shield className="w-5 h-5 text-text-primary" />
                            </div>
                            <h3 className="font-bold text-text-primary">Detection Engine</h3>
                        </div>
                        <div className="space-y-3">
                            <div className="flex justify-between items-center">
                                <span className="text-sm text-text-secondary">Status</span>
                                <span className={`px-2 py-0.5 text-xs font-semibold rounded-full border ${getStatusBadgeClass(healthData?.services?.detection?.status)}`}>
                                    {healthData?.services?.detection?.status || 'Unknown'}
                                </span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-sm text-text-secondary">Signatures</span>
                                <span className="text-sm font-mono text-text-primary">{healthData?.services?.detection?.signatures || 'N/A'}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* System Metrics */}
            <div>
                <h2 className="text-lg font-bold text-text-primary mb-4">System Metrics</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                    <div className="card p-5">
                        <div className="flex items-center gap-2 mb-3">
                            <Cpu className="w-4 h-4 text-text-secondary" />
                            <span className="text-sm text-text-secondary font-medium">Platform</span>
                        </div>
                        <p className="text-lg font-bold text-text-primary">{healthData?.system?.platform || 'N/A'}</p>
                        <p className="text-xs text-text-tertiary mt-1">Node {healthData?.system?.nodeVersion || 'N/A'}</p>
                    </div>
                    <div className="card p-5">
                        <div className="flex items-center gap-2 mb-3">
                            <Activity className="w-4 h-4 text-text-secondary" />
                            <span className="text-sm text-text-secondary font-medium">Memory Usage</span>
                        </div>
                        <p className="text-lg font-bold text-text-primary">
                            {healthData?.system?.memory?.used || 'N/A'}
                        </p>
                        <p className="text-xs text-text-tertiary mt-1">of {healthData?.system?.memory?.total || 'N/A'}</p>
                    </div>
                    <div className="card p-5">
                        <div className="flex items-center gap-2 mb-3">
                            <Activity className="w-4 h-4 text-text-secondary" />
                            <span className="text-sm text-text-secondary font-medium">Total Sensors</span>
                        </div>
                        <p className="text-lg font-bold text-text-primary">{healthData?.metrics?.sensors?.total || 0}</p>
                        <p className="text-xs text-text-tertiary mt-1">{healthData?.metrics?.sensors?.active || 0} active</p>
                    </div>
                    <div className="card p-5">
                        <div className="flex items-center gap-2 mb-3">
                            <AlertCircle className="w-4 h-4 text-text-secondary" />
                            <span className="text-sm text-text-secondary font-medium">Total Alerts</span>
                        </div>
                        <p className="text-lg font-bold text-text-primary">{healthData?.metrics?.alerts?.total || 0}</p>
                        <p className="text-xs text-text-tertiary mt-1">{healthData?.metrics?.alerts?.critical || 0} critical</p>
                    </div>
                </div>
            </div>

            {/* Auto-refresh indicator */}
            <div className="text-center">
                <p className="text-xs text-text-tertiary">
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 bg-status-success rounded-full animate-pulse" />
                        Auto-refreshing every 30 seconds
                    </span>
                </p>
            </div>
        </div>
    );
}
