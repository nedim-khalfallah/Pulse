'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Radio, Filter, Search, Plus, Power, Trash2, X, ChevronDown, ChevronRight, Activity, Wifi, WifiOff, ExternalLink } from 'lucide-react';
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
}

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

    // Register modal
    const [showRegisterModal, setShowRegisterModal] = useState(false);
    const [registerForm, setRegisterForm] = useState({
        hostname: '',
        sensorType: 'network',
        clientId: '',
        ipAddress: '',
    });
    const [registering, setRegistering] = useState(false);

    // Action states
    const [actionLoading, setActionLoading] = useState<number | null>(null);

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
            fetchData();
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
            fetchData();
        } catch (error) {
            console.error('Failed to delete sensor:', error);
        } finally {
            setActionLoading(null);
        }
    };

    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        setRegistering(true);
        try {
            await sensorsService.register(registerForm);
            setShowRegisterModal(false);
            setRegisterForm({ hostname: '', sensorType: 'network', clientId: '', ipAddress: '' });
            fetchData();
        } catch (error) {
            console.error('Failed to register sensor:', error);
            alert('Failed to register sensor');
        } finally {
            setRegistering(false);
        }
    };

    const toggleGroup = (clientId: string) => {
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

    // Group sensors by client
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
                return 'bg-status-success/10 text-status-success border-status-success/20';
            case 'inactive':
            case 'offline':
                return 'bg-status-critical/10 text-status-critical border-status-critical/20';
            case 'degraded':
                return 'bg-status-warning/10 text-status-warning border-status-warning/20';
            default:
                return 'bg-bg-tertiary text-text-secondary border-border-medium';
        }
    };

    const getStatusIcon = (status: string) => {
        switch (status?.toLowerCase()) {
            case 'active':
            case 'online':
                return <Wifi className="w-4 h-4 text-status-success" />;
            case 'inactive':
            case 'offline':
                return <WifiOff className="w-4 h-4 text-status-critical" />;
            default:
                return <Activity className="w-4 h-4 text-status-warning" />;
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full">
                <div className="text-lg text-text-secondary animate-pulse">Loading sensors...</div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-text-primary">Sensor Management</h1>
                    <p className="text-text-secondary mt-1">Cross-client sensor monitoring and control</p>
                </div>
                <div className="flex items-center gap-3">
                    <div className="flex space-x-2">
                        <button
                            onClick={() => setViewMode('list')}
                            className={`btn ${viewMode === 'list' ? 'btn-primary' : 'btn-secondary'}`}
                        >
                            List View
                        </button>
                        <button
                            onClick={() => setViewMode('grouped')}
                            className={`btn ${viewMode === 'grouped' ? 'btn-primary' : 'btn-secondary'}`}
                        >
                            Group by Client
                        </button>
                    </div>
                    <button onClick={() => setShowRegisterModal(true)} className="btn btn-primary flex items-center gap-2">
                        <Plus className="w-4 h-4" />
                        Register Sensor
                    </button>
                </div>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="card p-5 flex items-center justify-between">
                    <div>
                        <p className="text-text-secondary text-sm font-medium">Total Sensors</p>
                        <p className="text-2xl font-bold text-text-primary mt-1">{stats?.total || 0}</p>
                    </div>
                    <div className="p-3 bg-bg-elevated rounded-lg border border-border-medium">
                        <Radio className="w-6 h-6 text-text-primary" />
                    </div>
                </div>
                <div className="card p-5 flex items-center justify-between">
                    <div>
                        <p className="text-text-secondary text-sm font-medium">Online</p>
                        <p className="text-2xl font-bold text-status-success mt-1">{stats?.online || 0}</p>
                    </div>
                    <div className="p-3 bg-status-success/10 rounded-lg border border-status-success/20">
                        <Wifi className="w-6 h-6 text-status-success" />
                    </div>
                </div>
                <div className="card p-5 flex items-center justify-between">
                    <div>
                        <p className="text-text-secondary text-sm font-medium">Offline</p>
                        <p className="text-2xl font-bold text-status-critical mt-1">{stats?.offline || 0}</p>
                    </div>
                    <div className="p-3 bg-status-critical/10 rounded-lg border border-status-critical/20">
                        <WifiOff className="w-6 h-6 text-status-critical" />
                    </div>
                </div>
                <div className="card p-5 flex items-center justify-between">
                    <div>
                        <p className="text-text-secondary text-sm font-medium">Degraded</p>
                        <p className="text-2xl font-bold text-status-warning mt-1">{stats?.degraded || 0}</p>
                    </div>
                    <div className="p-3 bg-status-warning/10 rounded-lg border border-status-warning/20">
                        <Activity className="w-6 h-6 text-status-warning" />
                    </div>
                </div>
            </div>

            {/* Filters */}
            <div className="card p-4">
                <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                    <div className="relative md:col-span-2">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                        <input
                            type="text"
                            placeholder="Search by hostname or IP..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-10"
                        />
                    </div>
                    <div className="relative">
                        <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                        <select
                            value={filterClient}
                            onChange={(e) => setFilterClient(e.target.value)}
                            className="w-full pl-10 appearance-none"
                        >
                            <option value="">All Organizations</option>
                            {clients.map(client => (
                                <option key={client.id} value={client.id}>{client.name}</option>
                            ))}
                        </select>
                    </div>
                    <select
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value)}
                        className="w-full"
                    >
                        <option value="">All Statuses</option>
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                        <option value="degraded">Degraded</option>
                    </select>
                    <select
                        value={filterType}
                        onChange={(e) => setFilterType(e.target.value)}
                        className="w-full"
                    >
                        <option value="">All Types</option>
                        {sensorTypes.map(type => (
                            <option key={type} value={type}>{type}</option>
                        ))}
                    </select>
                </div>
            </div>

            {/* Sensors Content */}
            <div className="space-y-4">
                {viewMode === 'list' ? (
                    <div className="card overflow-hidden">
                        <table>
                            <thead>
                                <tr>
                                    <th>Status</th>
                                    <th>Hostname</th>
                                    <th>Type</th>
                                    <th>Organization</th>
                                    <th>IP Address</th>
                                    <th>Last Heartbeat</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredSensors.length > 0 ? (
                                    filteredSensors.map((sensor) => (
                                        <tr key={sensor.id} className="hover:bg-bg-tertiary/50 transition-colors">
                                            <td>
                                                <div className="flex items-center gap-2">
                                                    {getStatusIcon(sensor.status)}
                                                    <span className={`px-2 py-0.5 inline-flex text-xs font-semibold rounded-full border ${getStatusBadge(sensor.status)}`}>
                                                        {sensor.status}
                                                    </span>
                                                </div>
                                            </td>
                                            <td>
                                                <Link
                                                    href={`/sensors/${sensor.id}`}
                                                    className="text-sm font-medium text-text-primary hover:underline"
                                                >
                                                    {sensor.hostname}
                                                </Link>
                                                {sensor.version && <div className="text-xs text-text-tertiary">v{sensor.version}</div>}
                                            </td>
                                            <td>
                                                <span className="text-xs font-mono text-text-secondary bg-bg-tertiary px-2 py-1 rounded border border-border-medium">
                                                    {sensor.sensorType}
                                                </span>
                                            </td>
                                            <td className="text-sm text-text-secondary">{sensor.client?.name}</td>
                                            <td className="text-sm text-text-secondary font-mono text-xs">{sensor.ipAddress || '—'}</td>
                                            <td className="text-xs text-text-secondary">
                                                {sensor.lastHeartbeat ? new Date(sensor.lastHeartbeat).toLocaleString() : 'Never'}
                                            </td>
                                            <td>
                                                <div className="flex items-center gap-2">
                                                    <Link
                                                        href={`/sensors/${sensor.id}`}
                                                        className="p-1.5 rounded-md text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary transition-colors"
                                                        title="View details"
                                                    >
                                                        <ExternalLink className="w-4 h-4" />
                                                    </Link>
                                                    <button
                                                        onClick={() => handleToggleStatus(sensor)}
                                                        disabled={actionLoading === sensor.id}
                                                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${sensor.status === 'active'
                                                            ? 'text-status-success hover:bg-status-success/10'
                                                            : 'text-text-tertiary hover:bg-bg-tertiary'
                                                            }`}
                                                        title={sensor.status === 'active' ? 'Disable' : 'Enable'}
                                                    >
                                                        <Power className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(sensor.id)}
                                                        disabled={actionLoading === sensor.id}
                                                        className="p-1.5 rounded-md text-text-tertiary hover:text-status-critical hover:bg-status-critical/10 transition-colors cursor-pointer"
                                                        title="Delete"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan={7} className="text-center py-8 text-text-secondary">
                                            No sensors found matching your criteria.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    Object.entries(groupedSensors).map(([clientId, group]) => (
                        <div key={clientId} className="card overflow-hidden">
                            <button
                                onClick={() => toggleGroup(clientId)}
                                className="w-full px-6 py-4 flex items-center justify-between hover:bg-bg-tertiary/50 transition-colors"
                            >
                                <div className="flex items-center space-x-4">
                                    <div className="p-2 rounded-lg bg-bg-tertiary text-text-secondary">
                                        <Radio className="w-5 h-5" />
                                    </div>
                                    <div className="text-left">
                                        <h3 className="text-lg font-bold text-text-primary">{group.name}</h3>
                                        <p className="text-sm text-text-secondary">
                                            {group.sensors.length} Sensors · {group.sensors.filter(s => s.status === 'active').length} Online
                                        </p>
                                    </div>
                                </div>
                                {expandedClients.has(clientId) ? (
                                    <ChevronDown className="w-5 h-5 text-text-secondary" />
                                ) : (
                                    <ChevronRight className="w-5 h-5 text-text-secondary" />
                                )}
                            </button>

                            {expandedClients.has(clientId) && (
                                <div className="border-t border-border-medium">
                                    <table>
                                        <thead>
                                            <tr>
                                                <th>Status</th>
                                                <th>Hostname</th>
                                                <th>Type</th>
                                                <th>IP Address</th>
                                                <th>Last Heartbeat</th>
                                                <th>Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {group.sensors.map((sensor) => (
                                                <tr key={sensor.id} className="hover:bg-bg-tertiary/50 transition-colors">
                                                    <td>
                                                        <div className="flex items-center gap-2">
                                                            {getStatusIcon(sensor.status)}
                                                            <span className={`px-2 py-0.5 inline-flex text-xs font-semibold rounded-full border ${getStatusBadge(sensor.status)}`}>
                                                                {sensor.status}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <Link
                                                            href={`/sensors/${sensor.id}`}
                                                            className="text-sm font-medium text-text-primary hover:underline"
                                                        >
                                                            {sensor.hostname}
                                                        </Link>
                                                    </td>
                                                    <td>
                                                        <span className="text-xs font-mono text-text-secondary bg-bg-tertiary px-2 py-1 rounded border border-border-medium">
                                                            {sensor.sensorType}
                                                        </span>
                                                    </td>
                                                    <td className="text-sm text-text-secondary font-mono text-xs">{sensor.ipAddress || '—'}</td>
                                                    <td className="text-xs text-text-secondary">
                                                        {sensor.lastHeartbeat ? new Date(sensor.lastHeartbeat).toLocaleString() : 'Never'}
                                                    </td>
                                                    <td>
                                                        <div className="flex items-center gap-2">
                                                            <Link
                                                                href={`/sensors/${sensor.id}`}
                                                                className="p-1.5 rounded-md text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary transition-colors"
                                                                title="View details"
                                                            >
                                                                <ExternalLink className="w-4 h-4" />
                                                            </Link>
                                                            <button
                                                                onClick={() => handleToggleStatus(sensor)}
                                                                disabled={actionLoading === sensor.id}
                                                                className={`p-1.5 rounded-md transition-colors cursor-pointer ${sensor.status === 'active'
                                                                    ? 'text-status-success hover:bg-status-success/10'
                                                                    : 'text-text-tertiary hover:bg-bg-tertiary'
                                                                    }`}
                                                                title={sensor.status === 'active' ? 'Disable' : 'Enable'}
                                                            >
                                                                <Power className="w-4 h-4" />
                                                            </button>
                                                            <button
                                                                onClick={() => handleDelete(sensor.id)}
                                                                disabled={actionLoading === sensor.id}
                                                                className="p-1.5 rounded-md text-text-tertiary hover:text-status-critical hover:bg-status-critical/10 transition-colors cursor-pointer"
                                                                title="Delete"
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    ))
                )}
            </div>

            {/* Register Sensor Modal */}
            {showRegisterModal && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
                    <div className="card w-full max-w-lg mx-4 p-0 overflow-hidden">
                        <div className="flex items-center justify-between px-6 py-4 border-b border-border-medium">
                            <h2 className="text-lg font-bold text-text-primary">Register New Sensor</h2>
                            <button onClick={() => setShowRegisterModal(false)} className="p-1 hover:bg-bg-tertiary rounded-md transition-colors cursor-pointer">
                                <X className="w-5 h-5 text-text-secondary" />
                            </button>
                        </div>
                        <form onSubmit={handleRegister} className="p-6 space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-text-secondary mb-1">Organization *</label>
                                <select
                                    value={registerForm.clientId}
                                    onChange={(e) => setRegisterForm({ ...registerForm, clientId: e.target.value })}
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
                                <label className="block text-sm font-medium text-text-secondary mb-1">Hostname *</label>
                                <input
                                    type="text"
                                    value={registerForm.hostname}
                                    onChange={(e) => setRegisterForm({ ...registerForm, hostname: e.target.value })}
                                    required
                                    placeholder="e.g., sensor-prod-01"
                                    className="w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-text-secondary mb-1">Sensor Type *</label>
                                <select
                                    value={registerForm.sensorType}
                                    onChange={(e) => setRegisterForm({ ...registerForm, sensorType: e.target.value })}
                                    className="w-full"
                                >
                                    <option value="network">Network</option>
                                    <option value="host">Host</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-text-secondary mb-1">IP Address</label>
                                <input
                                    type="text"
                                    value={registerForm.ipAddress}
                                    onChange={(e) => setRegisterForm({ ...registerForm, ipAddress: e.target.value })}
                                    placeholder="e.g., 192.168.1.100"
                                    className="w-full"
                                />
                            </div>
                            <div className="flex justify-end gap-3 pt-4 border-t border-border-medium">
                                <button type="button" onClick={() => setShowRegisterModal(false)} className="btn btn-secondary">
                                    Cancel
                                </button>
                                <button type="submit" disabled={registering} className="btn btn-primary">
                                    {registering ? 'Registering...' : 'Register Sensor'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
