'use client';

import { use, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    ArrowLeft, Server, Wifi, WifiOff, Activity, Clock, HardDrive, Power, Trash2, 
    Radio, Building2, FileText, RefreshCw, ShieldAlert, Fingerprint, Calendar, 
    Settings, AlertTriangle, Terminal, Code, Cpu, Network
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { sensorsService } from '@/lib/api-services';

interface SensorDetail {
    id: number;
    serialNumber: string;
    hostname: string;
    sensorType: string;
    status: string;
    ipAddress: string | null;
    macAddress: string | null;
    softwareVersion: string | null;
    agentVersion: string | null;
    lastSeenAt: string | null;
    lastHeartbeatAt: string | null;
    createdAt: string;
    isEnabled: boolean;
    client: { id: string; name: string };
}

interface SensorLog {
    id: number;
    eventType: string;
    timestamp: string;
    payload: any;
}

export default function SensorDetailPage(props: { params: Promise<{ id: string }> }) {
    const params = use(props.params);
    const router = useRouter();
    const sensorId = parseInt(params.id, 10);

    const [sensor, setSensor] = useState<SensorDetail | null>(null);
    const [logs, setLogs] = useState<SensorLog[]>([]);
    const [loading, setLoading] = useState(true);
    const [logsLoading, setLogsLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState(false);
    const [expandedLogId, setExpandedLogId] = useState<number | null>(null);
    const [error, setError] = useState('');

    const fetchSensor = useCallback(async () => {
        try {
            const data = await sensorsService.getOne(sensorId);
            setSensor(data);
        } catch (err) {
            console.error('Failed to fetch sensor specs:', err);
            setError('Failed to load sensor specifications from fleet registry.');
        } finally {
            setLoading(false);
        }
    }, [sensorId]);

    const fetchLogs = useCallback(async () => {
        setLogsLoading(true);
        try {
            const data = await sensorsService.getLogs(sensorId, 50);
            setLogs(Array.isArray(data) ? data : data.items || []);
        } catch (err) {
            console.error('Failed to fetch sensor telemetry logs:', err);
        } finally {
            setLogsLoading(false);
        }
    }, [sensorId]);

    useEffect(() => {
        fetchSensor();
        fetchLogs();
    }, [fetchSensor, fetchLogs]);

    const handleToggleStatus = async () => {
        if (!sensor) return;
        setActionLoading(true);
        try {
            if (sensor.status === 'active' || sensor.status === 'online') {
                await sensorsService.disable(sensor.id);
            } else {
                await sensorsService.enable(sensor.id);
            }
            await fetchSensor();
        } catch (err) {
            console.error('Failed to toggle sensor active state:', err);
        } finally {
            setActionLoading(false);
        }
    };

    const handleDelete = async () => {
        if (!sensor) return;
        if (!confirm(`Are you sure you want to permanently decommission sensor "${sensor.hostname}"?`)) return;
        setActionLoading(true);
        try {
            await sensorsService.delete(sensor.id);
            router.push('/sensors');
        } catch (err) {
            console.error('Failed to delete sensor:', err);
            setActionLoading(false);
        }
    };

    const getStatusInfo = (status: string) => {
        switch (status?.toLowerCase()) {
            case 'active':
            case 'online':
                return { cls: 'bg-status-success/10 text-status-success border-status-success/20', label: 'Online' };
            case 'degraded':
                return { cls: 'bg-status-warning/10 text-status-warning border-status-warning/20', label: 'Degraded' };
            default:
                return { cls: 'bg-status-critical/10 text-status-critical border-status-critical/20', label: 'Offline' };
        }
    };

    const getEventTypeColor = (eventType: string) => {
        const e = eventType?.toLowerCase() ?? '';
        if (e.includes('alert') || e.includes('threat') || e.includes('error')) return 'text-status-critical';
        if (e.includes('warn')) return 'text-status-warning';
        if (e.includes('heartbeat') || e.includes('connect')) return 'text-status-healthy';
        return 'text-text-secondary';
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center p-16 text-xs text-text-tertiary">
                <RefreshCw className="w-5 h-5 animate-spin mr-3 text-brand-sage" />
                <span>Loading fleet node telemetry console...</span>
            </div>
        );
    }

    if (!sensor) {
        return (
            <div className="space-y-4">
                <Link href="/sensors" className="inline-flex items-center gap-1.5 text-xs text-text-secondary hover:text-text-primary transition-colors font-bold uppercase tracking-wider">
                    <ArrowLeft className="w-3.5 h-3.5" /> Back to Sensors
                </Link>
                <div className="card p-8 text-center text-text-secondary text-xs border border-status-critical/20 bg-status-critical/5">
                    <AlertTriangle className="w-8 h-8 text-status-critical mx-auto mb-2" />
                    <span>Specified sensor node could not be located.</span>
                </div>
            </div>
        );
    }

    const statusInfo = getStatusInfo(sensor.status);
    const isOnline = sensor.status === 'active' || sensor.status === 'online';

    return (
        <div className="space-y-6 pb-16">
            {/* Header & Navigation */}
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-2">
                    <Link
                        href="/sensors"
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-text-tertiary hover:text-text-secondary transition-colors uppercase tracking-wider"
                    >
                        <ArrowLeft className="w-3.5 h-3.5" /> Back to Sensor Fleet
                    </Link>
                    
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-brand-teal/10 rounded-lg text-brand-teal shrink-0">
                            <Radio className="w-6 h-6 animate-pulse" />
                        </div>
                        <div>
                            <h1 className="text-3xl font-display font-medium tracking-tight text-brand-teal">
                                {sensor.hostname}
                            </h1>
                            <div className="flex items-center gap-2 mt-1">
                                <code className="text-[10px] font-mono bg-bg-primary border border-border-primary/30 px-2 py-0.5 rounded text-text-tertiary">
                                    ID #{sensor.id}
                                </code>
                                <span className={`px-2.5 py-0.5 rounded text-[10px] font-bold border flex items-center gap-1 w-fit uppercase tracking-wider ${statusInfo.cls}`}>
                                    {isOnline ? (
                                        <Wifi className="w-3 h-3" />
                                    ) : (
                                        <WifiOff className="w-3 h-3" />
                                    )}
                                    {statusInfo.label}
                                </span>
                                <span className="text-[10px] text-text-tertiary select-none">•</span>
                                <span className="text-[10px] text-text-tertiary font-mono font-semibold uppercase">{sensor.client?.name}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Main Controls */}
                <div className="flex items-center gap-2 shrink-0">
                    <button
                        onClick={handleToggleStatus}
                        disabled={actionLoading}
                        className={`btn btn-sm flex items-center gap-1.5 text-xs h-8 px-4 cursor-pointer font-bold uppercase tracking-wider ${
                            isOnline ? 'btn-secondary' : 'btn-primary'
                        }`}
                    >
                        <Power className="w-3.5 h-3.5" />
                        {actionLoading ? 'Writing...' : isOnline ? 'Deactivate Ingest' : 'Activate Ingest'}
                    </button>
                    <button
                        onClick={handleDelete}
                        disabled={actionLoading}
                        className="btn btn-sm btn-secondary border-status-critical text-status-critical hover:bg-status-critical/10 flex items-center gap-1.5 text-xs h-8 px-4 cursor-pointer font-bold uppercase tracking-wider"
                    >
                        <Trash2 className="w-3.5 h-3.5" />
                        Decommission
                    </button>
                </div>
            </div>

            {/* Diagnostics Stats Cards Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                    { icon: Server, label: 'Sensor Type', value: sensor.sensorType?.replace('_', ' ') || 'Host Agent', desc: 'Ingestion Layer' },
                    { icon: HardDrive, label: 'IP Address', value: sensor.ipAddress || '—', mono: true, desc: 'Local Gateway' },
                    { icon: Network, label: 'MAC Address', value: sensor.macAddress || '—', mono: true, desc: 'Hardware Address' },
                    { icon: Fingerprint, label: 'Serial Number', value: sensor.serialNumber || '—', mono: true, desc: 'Asset Identifier' }
                ].map(({ icon: Icon, label, value, mono, desc }) => (
                    <div key={label} className="card p-4 flex flex-col justify-between hover:border-border-primary/75 transition-all">
                        <div className="flex items-center justify-between text-text-tertiary mb-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider">{label}</span>
                            <Icon className="w-3.5 h-3.5 text-brand-teal" />
                        </div>
                        <div>
                            <p className={`text-text-primary text-sm font-bold truncate ${mono ? 'font-mono' : ''}`}>{value}</p>
                            <p className="text-[9px] text-text-tertiary mt-0.5 font-medium">{desc}</p>
                        </div>
                    </div>
                ))}
            </div>

            {/* Additional Fleet Specifications Panel */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="card p-4 md:col-span-2 space-y-4">
                    <h3 className="text-xs font-bold text-text-primary uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-border-primary/20">
                        <Cpu className="w-3.5 h-3.5 text-brand-sage" /> System &amp; Software Metadata
                    </h3>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                        <div>
                            <p className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider mb-0.5">Software version</p>
                            <p className="text-text-primary font-mono font-medium">{sensor.softwareVersion ? `v${sensor.softwareVersion}` : '—'}</p>
                        </div>
                        <div>
                            <p className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider mb-0.5">Agent version</p>
                            <p className="text-text-primary font-mono font-medium">{sensor.agentVersion ? `agent v${sensor.agentVersion}` : 'v1.0.0'}</p>
                        </div>
                        <div>
                            <p className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider mb-0.5">Registration Timestamp</p>
                            <p className="text-text-primary font-medium">{sensor.createdAt ? new Date(sensor.createdAt).toLocaleDateString() : '—'}</p>
                        </div>
                        <div className="col-span-2">
                            <p className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider mb-0.5">Last Seen Heartbeat Sync</p>
                            <p className="text-text-primary font-medium">
                                {sensor.lastHeartbeatAt ? new Date(sensor.lastHeartbeatAt).toLocaleString() : 'Never'}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Telemetry Posture Segmented Ingestion Gauge */}
                <div className="card p-4 flex flex-col justify-between">
                    <h3 className="text-xs font-bold text-text-primary uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-border-primary/20">
                        <Activity className="w-3.5 h-3.5 text-brand-teal" /> Ingest Posture
                    </h3>
                    
                    <div className="space-y-3.5 py-2 text-xs">
                        <div className="space-y-1">
                            <div className="flex justify-between font-medium">
                                <span className="text-text-secondary">Ingest Capacity</span>
                                <span className="font-mono text-brand-sage font-bold">{isOnline ? '100%' : '0%'}</span>
                            </div>
                            <div className="h-1.5 w-full bg-black/30 rounded-full overflow-hidden flex gap-0.5">
                                {[...Array(10)].map((_, i) => (
                                    <div 
                                        key={i} 
                                        className={`h-full flex-1 transition-all ${
                                            isOnline 
                                                ? 'bg-status-healthy shadow-[0_0_4px_#67C090]' 
                                                : 'bg-border-primary/40'
                                        }`} 
                                    />
                                ))}
                            </div>
                        </div>

                        <div className="flex justify-between items-center text-[11px] pt-1">
                            <span className="text-text-tertiary">Operational State:</span>
                            <span className={`font-bold uppercase tracking-wide text-[10px] ${
                                isOnline ? 'text-status-healthy' : 'text-status-critical'
                            }`}>
                                {isOnline ? 'Active Ingest' : 'Suspended Ingest'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* High Density Telemetry Logs Console */}
            <div className="card overflow-hidden border border-border-primary/45 shadow-sm">
                <div className="flex items-center justify-between px-6 py-4 border-b border-border-primary/30 bg-bg-primary">
                    <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-brand-teal" />
                        <h2 className="font-bold text-text-primary uppercase tracking-wider text-xs">Sensor Telemetry Logs Stream</h2>
                        <span className="text-[9px] font-bold text-brand-sage bg-brand-sage/5 border border-brand-sage/20 px-2 py-0.5 rounded-full uppercase tracking-wider leading-none">
                            Last 50 Events
                        </span>
                    </div>
                    <button
                        onClick={fetchLogs}
                        disabled={logsLoading}
                        className="btn btn-sm btn-secondary flex items-center gap-1 text-[10px] h-7 px-3 uppercase tracking-wider cursor-pointer"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${logsLoading ? 'animate-spin' : ''}`} />
                        Refresh Logs
                    </button>
                </div>

                {logsLoading ? (
                    <div className="p-16 flex items-center justify-center text-text-tertiary text-xs">
                        <RefreshCw className="w-4 h-4 animate-spin mr-3 text-brand-sage" /> Loading telemetry stream data...
                    </div>
                ) : logs.length === 0 ? (
                    <div className="p-16 flex flex-col items-center justify-center text-center">
                        <Terminal className="w-10 h-10 mb-3.5 opacity-25 text-brand-sage" />
                        <h4 className="text-sm font-bold text-text-secondary">No logs reported</h4>
                        <p className="text-xs text-text-tertiary mt-0.5">Waiting for the endpoint agent to publish heartbeat packets.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                            <thead>
                                <tr className="bg-brand-teal text-white border-b border-border-primary/30 text-xs">
                                    <th className="pl-6 py-3.5 font-bold uppercase tracking-wider text-white">Event Log Time</th>
                                    <th className="py-3.5 font-bold uppercase tracking-wider text-white">Ingest Event Type</th>
                                    <th className="pr-6 py-3.5 font-bold uppercase tracking-wider text-white">Payload Data Preview</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border-primary/20 text-xs bg-bg-secondary">
                                {logs.map((log) => {
                                    const isExpanded = expandedLogId === log.id;
                                    return (
                                        <>
                                            <tr 
                                                key={log.id} 
                                                onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                                                className="hover:bg-bg-tertiary/50 transition-all cursor-pointer group"
                                            >
                                                <td className="pl-6 py-3.5 font-mono text-[10px] text-text-secondary whitespace-nowrap">
                                                    {new Date(log.timestamp).toLocaleString()}
                                                </td>
                                                <td>
                                                    <span className={`font-mono font-bold uppercase tracking-wider text-[10px] ${getEventTypeColor(log.eventType)}`}>
                                                        {log.eventType}
                                                    </span>
                                                </td>
                                                <td className="pr-6 py-3.5 font-mono text-[10px] text-text-tertiary truncate max-w-[280px] lg:max-w-[480px]">
                                                    {log.payload
                                                        ? typeof log.payload === 'string'
                                                            ? log.payload.slice(0, 100)
                                                            : JSON.stringify(log.payload).slice(0, 100)
                                                        : '—'}
                                                </td>
                                            </tr>
                                            {isExpanded && (
                                                <tr key={`expand-${log.id}`}>
                                                    <td colSpan={3} className="px-6 py-4 bg-black/25 border-y border-border-primary/10">
                                                        <div className="bg-[#09111b] text-text-primary border border-border-primary/30 p-4 rounded-xl font-mono text-[10px] leading-relaxed shadow-inner overflow-x-auto relative max-h-[300px]">
                                                            <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 select-none">
                                                                <span className="h-1.5 w-1.5 rounded-full bg-status-healthy animate-pulse"></span>
                                                                <span className="text-[9px] font-bold text-text-tertiary uppercase tracking-wider">JSON payload console</span>
                                                            </div>
                                                            <pre className="text-brand-sage">{JSON.stringify(log.payload, null, 2)}</pre>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
