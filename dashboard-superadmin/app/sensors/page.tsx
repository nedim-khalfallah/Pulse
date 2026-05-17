'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { 
    Radio, Filter, Search, Plus, Power, Trash2, X, ChevronDown, 
    ChevronRight, Activity, Wifi, WifiOff, ExternalLink, RefreshCw, Server, HardDrive, Settings, ShieldAlert
} from 'lucide-react';
import { sensorsService, clientsService } from '@/lib/api-services';

interface Sensor {
    id: number;
    hostname: string;
    sensorType: string;
    status: string;
    ipAddress: string | null;
    lastHeartbeat: string | null;
    isEnabled: boolean;
    client: { id: string; name: string };
    os?: string;
    version?: string;
    createdAt?: string;
}

// ─── Shared UI Components ────────────────────────────────────────────────────

function Badge({ children, variant = 'default' }: { children: React.ReactNode, variant?: 'default' | 'success' | 'danger' | 'warning' }) {
    const variants = {
        default: 'bg-bg-tertiary text-text-secondary border-border-medium',
        success: 'bg-status-success/10 text-status-success border-status-success/20',
        danger: 'bg-status-danger/10 text-status-danger border-status-danger/20',
        warning: 'bg-status-warning/10 text-status-warning border-status-warning/20',
    };
    return (
        <span className={`px-2 py-0.5 rounded text-xs font-medium border flex items-center gap-1 w-fit ${variants[variant]}`}>
            {children}
        </span>
    );
}

function RegisterSensorModal({ clients, onClose, onRefresh }: { clients: any[], onClose: () => void, onRefresh: () => Promise<void> }) {
    const [form, setForm] = useState({
        hostname: '',
        sensorType: 'host_sensor',
        clientId: '',
        ipAddress: '',
        serialNumber: 'SN-' + Date.now(),
    });
    const [saving, setSaving] = useState(false);
    
    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            await sensorsService.register(form);
            await onRefresh();
            onClose();
        } catch (error) {
            console.error('Failed to register sensor:', error);
            alert('Failed to register sensor');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm transition-opacity" onClick={onClose} />
            <div className="relative w-full max-w-[500px] max-h-[90vh] bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] z-50 flex flex-col shadow-2xl animate-fade-in overflow-hidden">
                <div className="flex items-center justify-between px-6 py-4 border-b border-border-subtle bg-bg-primary shrink-0">
                    <h2 className="text-base font-bold text-text-primary">Register New Sensor</h2>
                    <button onClick={onClose} className="p-2 -mr-2 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-full transition-colors cursor-pointer">
                        ✕
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto p-6">
                    <form id="register-form" onSubmit={handleRegister} className="space-y-4">
                        <div>
                            <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">Organization *</label>
                            <select
                                value={form.clientId}
                                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                                required
                                className="w-full"
                            >
                                <option value="">Select organization...</option>
                                {clients.map(client => (
                                    <option key={client.id} value={client.id}>{client.name}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">Hostname *</label>
                            <input
                                type="text"
                                value={form.hostname}
                                onChange={(e) => setForm({ ...form, hostname: e.target.value })}
                                required
                                placeholder="e.g., sensor-prod-01"
                                className="w-full"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">Sensor Type *</label>
                            <select
                                value={form.sensorType}
                                onChange={(e) => setForm({ ...form, sensorType: e.target.value })}
                                className="w-full"
                            >
                                <option value="host_sensor">Host</option>
                                <option value="network_sensor">Network</option>
                                <option value="cloud_sensor">Cloud</option>
                                <option value="unified">Unified Agent</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-text-tertiary mb-1.5 uppercase tracking-wider">IP Address</label>
                            <input
                                type="text"
                                value={form.ipAddress}
                                onChange={(e) => setForm({ ...form, ipAddress: e.target.value })}
                                placeholder="e.g., 192.168.1.100"
                                className="w-full"
                            />
                        </div>
                    </form>
                </div>
                <div className="px-6 py-4 border-t border-border-subtle bg-bg-primary shrink-0 flex justify-end gap-3">
                    <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
                    <button type="submit" form="register-form" disabled={saving} className="btn btn-primary min-w-[100px] justify-center">
                        {saving ? 'Registering...' : 'Register'}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ─── Sensor Modal (Master-Detail) ────────────────────────────────────────────

function SensorModal({ sensor, onClose, onRefresh }: { sensor: Sensor | null, onClose: () => void, onRefresh: () => Promise<void> }) {
    const router = useRouter();
    const [activeTab, setActiveTab] = useState<'overview' | 'danger'>('overview');
    const [actionLoading, setActionLoading] = useState('');

    if (!sensor) return null;

    const handleToggleStatus = async () => {
        setActionLoading('toggle');
        try {
            if (sensor.status === 'active' || sensor.isEnabled) {
                await sensorsService.disable(sensor.id);
            } else {
                await sensorsService.enable(sensor.id);
            }
            await onRefresh();
            onClose();
        } catch (error) {
            console.error('Failed to toggle sensor:', error);
        } finally {
            setActionLoading('');
        }
    };

    const handleDelete = async () => {
        if (!confirm(`Are you sure you want to permanently delete sensor ${sensor.hostname}?`)) return;
        setActionLoading('delete');
        try {
            await sensorsService.delete(sensor.id);
            await onRefresh();
            onClose();
        } catch (error) {
            console.error('Failed to delete sensor:', error);
        } finally {
            setActionLoading('');
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm transition-opacity" onClick={onClose} />
            <div className="relative w-full max-w-[550px] max-h-[90vh] bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] z-50 flex flex-col shadow-2xl animate-fade-in overflow-hidden">
                {/* Header */}
                <div className="px-6 py-5 border-b border-border-subtle bg-bg-primary shrink-0">
                    <div className="flex items-start justify-between">
                        <div>
                            <h2 className="text-xl font-bold text-text-primary">{sensor.hostname}</h2>
                            <div className="flex items-center gap-3 mt-2">
                                <Badge variant={sensor.status === 'active' || sensor.status === 'online' ? 'success' : sensor.status === 'degraded' ? 'warning' : 'danger'}>
                                    {sensor.status === 'active' || sensor.status === 'online' ? <Wifi className="w-3 h-3" /> :
                                     sensor.status === 'degraded' ? <Activity className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                                    {sensor.status}
                                </Badge>
                                <span className="text-xs text-text-tertiary font-mono">{sensor.client?.name}</span>
                            </div>
                        </div>
                        <button onClick={onClose} className="p-2 -mr-2 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-full transition-colors cursor-pointer">✕</button>
                    </div>
                    
                    <div className="flex gap-6 mt-6 border-b border-border-subtle">
                        {[
                            { id: 'overview', label: 'Overview', icon: Settings },
                            { id: 'danger', label: 'Danger Zone', icon: ShieldAlert },
                        ].map(t => (
                            <button
                                key={t.id}
                                onClick={() => setActiveTab(t.id as any)}
                                className={`flex items-center gap-2 pb-3 px-1 text-sm font-medium border-b-2 transition-colors ${
                                    activeTab === t.id 
                                        ? 'border-text-primary text-text-primary' 
                                        : 'border-transparent text-text-tertiary hover:text-text-secondary'
                                }`}
                            >
                                <t.icon className="w-4 h-4" /> {t.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-6">
                    {activeTab === 'overview' && (
                        <div className="space-y-6">
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <p className="text-xs text-text-tertiary uppercase tracking-wider font-semibold mb-1">Sensor Type</p>
                                    <p className="text-sm font-mono text-text-primary">{sensor.sensorType}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-text-tertiary uppercase tracking-wider font-semibold mb-1">IP Address</p>
                                    <p className="text-sm font-mono text-text-primary">{sensor.ipAddress || '—'}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-text-tertiary uppercase tracking-wider font-semibold mb-1">Version</p>
                                    <p className="text-sm font-mono text-text-primary">{sensor.version ? `v${sensor.version}` : '—'}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-text-tertiary uppercase tracking-wider font-semibold mb-1">Last Heartbeat</p>
                                    <p className="text-sm text-text-primary">{sensor.lastHeartbeat ? new Date(sensor.lastHeartbeat).toLocaleString() : 'Never'}</p>
                                </div>
                            </div>
                            
                            <hr className="border-border-subtle" />
                            
                            <div>
                                <h3 className="text-sm font-semibold text-text-primary mb-2">Deep Dive</h3>
                                <p className="text-xs text-text-tertiary mb-4">View complete telemetry logs, historical data, and full configuration details for this sensor.</p>
                                <button 
                                    onClick={() => router.push(`/sensors/${sensor.id}`)}
                                    className="btn btn-secondary w-full justify-center"
                                >
                                    <ExternalLink className="w-4 h-4 mr-2" /> View Full Telemetry Page
                                </button>
                            </div>
                        </div>
                    )}

                    {activeTab === 'danger' && (
                        <div className="space-y-6">
                            <div className="p-4 border border-border-strong rounded-[var(--radius-lg)] space-y-4">
                                <div>
                                    <h3 className="text-sm font-semibold text-text-primary">Toggle Sensor</h3>
                                    <p className="text-xs text-text-tertiary mt-1">
                                        {sensor.status === 'active' || sensor.isEnabled
                                            ? "Disabling will stop this sensor from syncing data with the backend." 
                                            : "Enabling will restore this sensor's ability to sync data."}
                                    </p>
                                </div>
                                <button 
                                    onClick={handleToggleStatus}
                                    disabled={actionLoading === 'toggle'}
                                    className="btn btn-secondary w-full justify-center"
                                >
                                    {actionLoading === 'toggle' ? 'Processing...' : (sensor.status === 'active' || sensor.isEnabled ? 'Disable Sensor' : 'Enable Sensor')}
                                </button>
                            </div>

                            <div className="p-4 border border-status-danger/30 bg-status-danger/5 rounded-[var(--radius-lg)] space-y-4">
                                <div>
                                    <h3 className="text-sm font-semibold text-status-danger">Delete Sensor</h3>
                                    <p className="text-xs text-status-danger/80 mt-1">
                                        Permanently delete this sensor and all of its historical logs. <strong>This cannot be undone.</strong>
                                    </p>
                                </div>
                                <button 
                                    onClick={handleDelete}
                                    disabled={actionLoading === 'delete'}
                                    className="btn btn-danger w-full justify-center"
                                >
                                    {actionLoading === 'delete' ? 'Deleting...' : 'Delete Sensor'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function SensorsPage() {
    const [sensors, setSensors] = useState<Sensor[]>([]);
    const [clients, setClients] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState<any>(null);

    // Filters
    const [searchTerm, setSearchTerm] = useState('');
    const [filterClient, setFilterClient] = useState('');
    const [filterStatus, setFilterStatus] = useState('');
    const [filterType, setFilterType] = useState('');

    // View mode
    const [viewMode, setViewMode] = useState<'list' | 'grouped'>('list');
    const [expandedClients, setExpandedClients] = useState<Set<string>>(new Set());

    // Modals
    const [showRegisterModal, setShowRegisterModal] = useState(false);
    const [selectedSensor, setSelectedSensor] = useState<Sensor | null>(null);

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [sensorsData, statsData, clientsData] = await Promise.all([
                sensorsService.getAll(),
                sensorsService.getOverviewStats(),
                clientsService.getAll(),
            ]);
            setSensors(Array.isArray(sensorsData) ? sensorsData : sensorsData.items || []);
            setStats(statsData);
            setClients(clientsData);
        } catch (error) {
            console.error('Failed to fetch sensors data:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleToggleStatus = async (sensor: Sensor) => {
        setActionLoading(sensor.id);
        try {
            if (sensor.status === 'active' || sensor.isEnabled) {
                await sensorsService.disable(sensor.id);
            } else {
                await sensorsService.enable(sensor.id);
            }
            await fetchData();
        } catch (error) {
            console.error('Failed to toggle sensor:', error);
        } finally {
            setActionLoading(null);
        }
    };

    const handleDelete = async (id: number) => {
        if (!confirm('Are you sure you want to delete this sensor?')) return;
        setActionLoading(id);
        try {
            await sensorsService.delete(id);
            await fetchData();
        } catch (error) {
            console.error('Failed to delete sensor:', error);
        } finally {
            setActionLoading(null);
        }
    };

    const toggleGroup = (clientId: string, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        const newExpanded = new Set(expandedClients);
        if (newExpanded.has(clientId)) {
            newExpanded.delete(clientId);
        } else {
            newExpanded.add(clientId);
        }
        setExpandedClients(newExpanded);
    };

    const filteredSensors = sensors.filter(sensor => {
        const matchesSearch = sensor.hostname?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            sensor.ipAddress?.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesClient = !filterClient || sensor.client?.id === filterClient;
        const matchesStatus = !filterStatus || sensor.status === filterStatus;
        const matchesType = !filterType || sensor.sensorType === filterType;
        return matchesSearch && matchesClient && matchesStatus && matchesType;
    });

    const groupedSensors = filteredSensors.reduce((acc, sensor) => {
        const clientId = sensor.client?.id || 'unknown';
        const clientName = sensor.client?.name || 'Unknown Client';
        if (!acc[clientId]) {
            acc[clientId] = { name: clientName, sensors: [] };
        }
        acc[clientId].sensors.push(sensor);
        return acc;
    }, {} as Record<string, { name: string; sensors: Sensor[] }>);

    const sensorTypes = Array.from(new Set(sensors.map(s => s.sensorType).filter(Boolean)));

    const getStatusBadge = (status: string) => {
        switch (status?.toLowerCase()) {
            case 'active':
            case 'online':
                return 'success';
            case 'inactive':
            case 'offline':
                return 'danger';
            case 'degraded':
                return 'warning';
            default:
                return 'default';
        }
    };

    const renderSensorRow = (sensor: Sensor) => (
        <tr 
            key={sensor.id} 
            onClick={() => setSelectedSensor(sensor)}
            className="cursor-pointer group"
        >
            <td>
                <div className="flex items-center gap-2">
                    <Badge variant={getStatusBadge(sensor.status) as any}>
                        {sensor.status === 'active' || sensor.status === 'online' ? <Wifi className="w-3 h-3" /> :
                         sensor.status === 'degraded' ? <Activity className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                        {sensor.status}
                    </Badge>
                </div>
            </td>
            <td>
                <div className="text-sm font-medium text-text-primary flex items-center gap-1.5">
                    {sensor.hostname}
                </div>
                {sensor.version && <div className="text-xs text-text-tertiary font-mono mt-0.5">v{sensor.version}</div>}
            </td>
            <td>
                <span className="text-[11px] font-mono text-text-secondary uppercase tracking-wider font-semibold">
                    {sensor.sensorType}
                </span>
            </td>
            {viewMode === 'list' && (
                <td className="text-sm text-text-secondary">{sensor.client?.name}</td>
            )}
            <td className="text-sm text-text-secondary font-mono text-xs">{sensor.ipAddress || '—'}</td>
            <td className="text-xs text-text-secondary">
                {sensor.lastHeartbeat ? new Date(sensor.lastHeartbeat).toLocaleString() : 'Never'}
            </td>
            <td>
                <button 
                    className="p-1.5 text-text-tertiary hover:text-text-primary rounded-[var(--radius-sm)] transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                    title="View Details"
                >
                    <ChevronRight className="w-4 h-4" />
                </button>
            </td>
        </tr>
    );

    return (
        <div className="space-y-6 animate-fade-in relative">
            {showRegisterModal && (
                <RegisterSensorModal 
                    clients={clients} 
                    onClose={() => setShowRegisterModal(false)} 
                    onRefresh={fetchData} 
                />
            )}
            
            {/* Master-Detail Modal */}
            <SensorModal 
                sensor={selectedSensor}
                onClose={() => setSelectedSensor(null)}
                onRefresh={fetchData}
            />

            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
                        Sensor Management
                        {!loading && stats && (
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-status-success bg-status-success/10 border border-status-success/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                                    <Wifi className="w-3 h-3" /> {stats.online || 0}
                                </span>
                                {(stats.degraded > 0) && (
                                    <span className="text-xs font-semibold text-status-warning bg-status-warning/10 border border-status-warning/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                                        <Activity className="w-3 h-3" /> {stats.degraded}
                                    </span>
                                )}
                                <span className="text-xs font-semibold text-status-danger bg-status-danger/10 border border-status-danger/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                                    <WifiOff className="w-3 h-3" /> {stats.offline || 0}
                                </span>
                                <span className="text-xs font-normal text-text-tertiary bg-bg-tertiary px-2.5 py-0.5 rounded-full border border-border-medium ml-1">
                                    {stats.total || 0} Total
                                </span>
                            </div>
                        )}
                    </h1>
                    <p className="text-text-tertiary text-sm mt-1">Cross-client sensor monitoring and control.</p>
                </div>
                <div className="flex items-center gap-2">
                    <div className="flex bg-bg-secondary border border-border-medium rounded-lg p-0.5 mr-2">
                        <button
                            onClick={() => setViewMode('list')}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${viewMode === 'list' ? 'bg-bg-elevated text-text-primary shadow-sm' : 'text-text-tertiary hover:text-text-secondary'}`}
                        >
                            List View
                        </button>
                        <button
                            onClick={() => setViewMode('grouped')}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${viewMode === 'grouped' ? 'bg-bg-elevated text-text-primary shadow-sm' : 'text-text-tertiary hover:text-text-secondary'}`}
                        >
                            Grouped
                        </button>
                    </div>
                    <button onClick={() => fetchData()} className="btn btn-secondary flex items-center gap-2 text-sm h-9">
                        <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                    <button onClick={() => setShowRegisterModal(true)} className="btn btn-primary flex items-center gap-2 text-sm h-9">
                        <Plus className="w-3.5 h-3.5" /> Register Sensor
                    </button>
                </div>
            </div>

            {/* Filters */}
            <div className="card p-4">
                <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                    <div className="relative md:col-span-2 search-input">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-tertiary" />
                        <input
                            value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
                            placeholder="Search by hostname or IP…"
                            className="w-full pl-10"
                        />
                    </div>
                    <select value={filterClient} onChange={e => setFilterClient(e.target.value)} className="w-full">
                        <option value="">All Organizations</option>
                        {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="w-full">
                        <option value="">All Statuses</option>
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                        <option value="degraded">Degraded</option>
                    </select>
                    <select value={filterType} onChange={e => setFilterType(e.target.value)} className="w-full">
                        <option value="">All Types</option>
                        {sensorTypes.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                </div>
            </div>

            {/* Data Table */}
            <div className="card overflow-hidden">
                {loading ? (
                    <div className="flex items-center justify-center py-24 text-text-tertiary text-sm">
                        <RefreshCw className="w-5 h-5 animate-spin mr-3" /> Loading sensors…
                    </div>
                ) : filteredSensors.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 text-text-tertiary">
                        <Radio className="w-12 h-12 mb-4 opacity-20" />
                        <p className="text-base font-medium text-text-secondary">No sensors found</p>
                        <p className="text-sm mt-1">Try adjusting your filters or register a new sensor.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table>
                            <thead>
                                <tr>
                                    {['Status', 'Hostname', 'Type', ...(viewMode === 'list' ? ['Organization'] : []), 'IP Address', 'Last Heartbeat', ''].map(h => <th key={h}>{h}</th>)}
                                </tr>
                            </thead>
                            
                            {viewMode === 'list' ? (
                                <tbody>
                                    {filteredSensors.map(renderSensorRow)}
                                </tbody>
                            ) : (
                                Object.entries(groupedSensors).map(([clientId, group]) => (
                                    <tbody key={clientId} className="border-b last:border-0 border-border-subtle">
                                        <tr 
                                            onClick={(e) => toggleGroup(clientId, e)} 
                                            className="cursor-pointer border-b border-border-subtle"
                                        >
                                            <td colSpan={6} className="py-3 px-4">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-3">
                                                        <div className="p-1.5 rounded-md bg-bg-secondary border border-border-medium text-text-secondary">
                                                            <Radio className="w-4 h-4" />
                                                        </div>
                                                        <span className="font-bold text-text-primary text-sm">{group.name}</span>
                                                        <span className="text-xs text-text-tertiary bg-bg-secondary px-2 py-0.5 rounded-full border border-border-subtle">
                                                            {group.sensors.length} sensors
                                                        </span>
                                                    </div>
                                                    <div className="text-text-tertiary">
                                                        {expandedClients.has(clientId) ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                        {expandedClients.has(clientId) && group.sensors.map(sensor => renderSensorRow(sensor))}
                                    </tbody>
                                ))
                            )}
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
