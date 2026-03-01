'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    ArrowLeft,
    Server,
    Wifi,
    WifiOff,
    Activity,
    Clock,
    HardDrive,
    Power,
    Trash2,
    Radio,
    Building2,
    FileText,
    RefreshCw,
} from 'lucide-react';
import { sensorsService } from '@/lib/api-services';

interface SensorDetail {
    id: number;
    hostname: string;
    sensorType: string;
    status: string;
    ipAddress: string | null;
    lastHeartbeat: string | null;
    isEnabled: boolean;
    version?: string;
    os?: string;
    client: { id: string; name: string };
    createdAt?: string;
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

    useEffect(() => {
        fetchSensor();
        fetchLogs();
    }, [sensorId]);

    const fetchSensor = async () => {
        try {
            const data = await sensorsService.getOne(sensorId);
            setSensor(data);
        } catch (err) {
            console.error('Failed to fetch sensor:', err);
        } finally {
            setLoading(false);
        }
    };

    const fetchLogs = async () => {
        setLogsLoading(true);
        try {
            const data = await sensorsService.getLogs(sensorId, 50);
            setLogs(Array.isArray(data) ? data : data.items || []);
        } catch (err) {
            console.error('Failed to fetch sensor logs:', err);
        } finally {
            setLogsLoading(false);
        }
    };

    const handleToggleStatus = async () => {
        if (!sensor) return;
        setActionLoading(true);
        try {
            if (sensor.status === 'active' || sensor.isEnabled) {
                await sensorsService.disable(sensor.id);
            } else {
                await sensorsService.enable(sensor.id);
            }
            await fetchSensor();
        } catch (err) {
            console.error('Failed to toggle sensor:', err);
        } finally {
            setActionLoading(false);
        }
    };

    const handleDelete = async () => {
        if (!sensor) return;
        if (!confirm(`Delete sensor "${sensor.hostname}"? This cannot be undone.`)) return;
        setActionLoading(true);
        try {
            await sensorsService.delete(sensor.id);
            router.push('/sensors');
        } catch (err) {
            console.error('Failed to delete sensor:', err);
            setActionLoading(false);
        }
    };

    const getStatusBadge = (status: string) => {
        switch (status?.toLowerCase()) {
            case 'active':
            case 'online':
                return { cls: 'bg-status-success/10 text-status-success border-status-success/20', icon: <Wifi className="w-4 h-4" /> };
            case 'inactive':
            case 'offline':
                return { cls: 'bg-status-critical/10 text-status-critical border-status-critical/20', icon: <WifiOff className="w-4 h-4" /> };
            default:
                return { cls: 'bg-status-warning/10 text-status-warning border-status-warning/20', icon: <Activity className="w-4 h-4" /> };
        }
    };

    const getEventTypeColor = (eventType: string) => {
        const e = eventType?.toLowerCase() ?? '';
        if (e.includes('alert') || e.includes('threat') || e.includes('error')) return 'text-status-critical';
        if (e.includes('warn')) return 'text-status-warning';
        if (e.includes('heartbeat') || e.includes('connect')) return 'text-status-success';
        return 'text-text-secondary';
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full">
                <div className="text-lg text-text-secondary animate-pulse">Loading sensor...</div>
            </div>
        );
    }

    if (!sensor) {
        return (
            <div className="space-y-4">
                <Link href="/sensors" className="btn btn-secondary inline-flex items-center gap-2">
                    <ArrowLeft className="w-4 h-4" /> Back to Sensors
                </Link>
                <div className="card p-8 text-center text-text-secondary">Sensor not found.</div>
            </div>
        );
    }

    const statusInfo = getStatusBadge(sensor.status);
    const isOnline = sensor.status === 'active' || sensor.isEnabled;

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-start justify-between">
                <div className="space-y-2">
                    <Link
                        href="/sensors"
                        className="inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary transition-colors"
                    >
                        <ArrowLeft className="w-4 h-4" /> Back to Sensors
                    </Link>
                    <div className="flex items-center gap-3">
                        <div className="p-3 rounded-[var(--radius-md)] bg-bg-tertiary border border-border-medium">
                            <Radio className="w-6 h-6 text-text-secondary" />
                        </div>
                        <div>
                            <h1 className="text-3xl font-bold text-text-primary">{sensor.hostname}</h1>
                            <div className="flex items-center gap-3 mt-1">
                                <code className="text-xs font-mono bg-bg-tertiary px-2 py-0.5 rounded border border-border-subtle text-text-tertiary">
                                    ID #{sensor.id}
                                </code>
                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-full border ${statusInfo.cls}`}>
                                    {statusInfo.icon}
                                    {sensor.status}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2">
                    <button
                        onClick={handleToggleStatus}
                        disabled={actionLoading}
                        className={`btn flex items-center gap-2 ${isOnline ? 'btn-secondary' : 'btn-primary'}`}
                    >
                        <Power className="w-4 h-4" />
                        {actionLoading ? 'Working...' : isOnline ? 'Disable' : 'Enable'}
                    </button>
                    <button
                        onClick={handleDelete}
                        disabled={actionLoading}
                        className="btn btn-secondary flex items-center gap-2 text-status-critical hover:bg-status-critical/10 border-status-critical/30"
                    >
                        <Trash2 className="w-4 h-4" /> Delete
                    </button>
                </div>
            </div>

            {/* Info Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                    { icon: Server, label: 'Sensor Type', value: sensor.sensorType || '—' },
                    { icon: HardDrive, label: 'IP Address', value: sensor.ipAddress || '—', mono: true },
                    { icon: Building2, label: 'Organization', value: sensor.client?.name || '—' },
                    { icon: Clock, label: 'Last Heartbeat', value: sensor.lastHeartbeat ? new Date(sensor.lastHeartbeat).toLocaleString() : 'Never' },
                ].map(({ icon: Icon, label, value, mono }) => (
                    <div key={label} className="card p-5">
                        <div className="flex items-center gap-2 text-text-tertiary mb-2">
                            <Icon className="w-4 h-4" />
                            <span className="text-xs font-semibold uppercase tracking-wide">{label}</span>
                        </div>
                        <p className={`text-text-primary font-medium ${mono ? 'font-mono text-sm' : ''}`}>{value}</p>
                    </div>
                ))}
            </div>

            {/* Additional Info */}
            {(sensor.os || sensor.version || sensor.createdAt) && (
                <div className="card p-5">
                    <h2 className="text-sm font-semibold text-text-tertiary uppercase tracking-wide mb-3">Additional Information</h2>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                        {sensor.os && (
                            <div>
                                <p className="text-xs text-text-tertiary">Operating System</p>
                                <p className="text-sm text-text-primary mt-0.5">{sensor.os}</p>
                            </div>
                        )}
                        {sensor.version && (
                            <div>
                                <p className="text-xs text-text-tertiary">Agent Version</p>
                                <p className="text-sm text-text-primary font-mono mt-0.5">v{sensor.version}</p>
                            </div>
                        )}
                        {sensor.createdAt && (
                            <div>
                                <p className="text-xs text-text-tertiary">Registered</p>
                                <p className="text-sm text-text-primary mt-0.5">{new Date(sensor.createdAt).toLocaleDateString()}</p>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Telemetry Logs */}
            <div className="card overflow-hidden">
                <div className="flex items-center justify-between px-6 py-4 border-b border-border-subtle">
                    <div className="flex items-center gap-2">
                        <FileText className="w-5 h-5 text-text-secondary" />
                        <h2 className="font-bold text-text-primary">Recent Telemetry Logs</h2>
                        <span className="text-xs text-text-tertiary bg-bg-tertiary px-2 py-0.5 rounded-full border border-border-subtle">
                            Last 50
                        </span>
                    </div>
                    <button
                        onClick={fetchLogs}
                        disabled={logsLoading}
                        className="btn btn-secondary flex items-center gap-1.5 text-xs"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${logsLoading ? 'animate-spin' : ''}`} />
                        Refresh
                    </button>
                </div>

                {logsLoading ? (
                    <div className="p-8 text-center text-text-secondary animate-pulse">Loading logs...</div>
                ) : logs.length === 0 ? (
                    <div className="p-8 text-center text-text-secondary">No telemetry logs recorded yet.</div>
                ) : (
                    <div className="overflow-x-auto">
                        <table>
                            <thead>
                                <tr>
                                    <th>Time</th>
                                    <th>Event Type</th>
                                    <th>Payload Preview</th>
                                </tr>
                            </thead>
                            <tbody>
                                {logs.map((log) => (
                                    <tr key={log.id} className="hover:bg-bg-tertiary/40 transition-colors">
                                        <td className="text-xs text-text-secondary font-mono whitespace-nowrap">
                                            {new Date(log.timestamp).toLocaleString()}
                                        </td>
                                        <td>
                                            <span className={`text-xs font-semibold font-mono ${getEventTypeColor(log.eventType)}`}>
                                                {log.eventType}
                                            </span>
                                        </td>
                                        <td className="text-xs text-text-tertiary font-mono truncate max-w-xs">
                                            {log.payload
                                                ? typeof log.payload === 'string'
                                                    ? log.payload.slice(0, 120)
                                                    : JSON.stringify(log.payload).slice(0, 120)
                                                : '—'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
