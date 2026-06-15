'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { 
    Radio, Search, Plus, Power, Trash2, X, ChevronDown, 
    ChevronRight, Activity, Wifi, WifiOff, ExternalLink, RefreshCw, Server, HardDrive, Settings, ShieldAlert,
    Zap, Check, AlertTriangle, Shield, CheckCircle, Cpu, Network, Info
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { sensorsService, clientsService } from '@/lib/api-services';

interface Sensor {
    id: number;
    serialNumber: string;
    hostname: string;
    sensorType: string;
    status: string;
    softwareVersion: string | null;
    agentVersion: string | null;
    ipAddress: string | null;
    macAddress: string | null;
    lastSeenAt: string | null;
    lastHeartbeatAt: string | null;
    createdAt?: string;
    updatedAt?: string;
    client: { id: string; name: string };
    updateAvailable?: boolean;
}

interface Client {
    id: string;
    name: string;
}

// ─── Shared UI Components ────────────────────────────────────────────────────

function Badge({ children, variant = 'default' }: { children: React.ReactNode, variant?: 'default' | 'success' | 'danger' | 'warning' }) {
    const variants = {
        default: 'bg-bg-tertiary text-text-secondary border-border-medium',
        success: 'bg-status-success/10 text-status-success border-status-success/20',
        danger: 'bg-status-critical/10 text-status-critical border-status-critical/20',
        warning: 'bg-status-warning/10 text-status-warning border-status-warning/20',
    };
    return (
        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border flex items-center gap-1 w-fit uppercase tracking-wider ${variants[variant]}`}>
            {children}
        </span>
    );
}

// ─── Register Sensor Modal ───────────────────────────────────────────────────

function RegisterSensorModal({ clients, onClose, onRefresh }: { clients: Client[], onClose: () => void, onRefresh: () => Promise<void> }) {
    const [form, setForm] = useState({
        hostname: '',
        sensorType: 'host_sensor',
        clientId: '',
        ipAddress: '',
        macAddress: '',
        softwareVersion: '1.0.0',
        serialNumber: 'SN-' + Math.floor(10000000 + Math.random() * 90000000),
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const set = (field: string, value: string) => setForm(prev => ({ ...prev, [field]: value }));

    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true); setError('');
        try {
            await sensorsService.register(form);
            await onRefresh();
            onClose();
        } catch (err: any) {
            setError(err?.response?.data?.message || err.message || 'Failed to register sensor.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={onClose} />
            <motion.div 
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="relative w-full max-w-[480px] bg-bg-secondary border border-border-primary/50 rounded-2xl z-50 flex flex-col shadow-2xl overflow-hidden max-h-[85vh]"
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-border-primary/30 bg-bg-primary flex items-center justify-between shrink-0">
                    <div>
                        <h2 className="text-base font-bold text-brand-teal uppercase tracking-wider font-data">
                            Register Fleet Node
                        </h2>
                        <p className="text-[10px] text-text-tertiary mt-0.5">
                            Bind and provision a new security sensor to a workspace.
                        </p>
                    </div>
                    <button onClick={onClose} className="p-1.5 hover:bg-bg-hover text-text-tertiary hover:text-text-primary rounded-lg transition-colors cursor-pointer text-xs">✕</button>
                </div>

                {/* Body Content */}
                <div className="flex-1 overflow-y-auto p-5 text-xs scrollbar-none">
                    {error && (
                        <div className="mb-4 p-3 rounded-lg bg-status-critical/10 border border-status-critical/20 text-status-critical text-xs flex items-center gap-2">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    <form id="register-form" onSubmit={handleRegister} className="space-y-4">
                        <div className="space-y-1">
                            <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Client Organization *</label>
                            <select
                                value={form.clientId}
                                onChange={(e) => set('clientId', e.target.value)}
                                required
                                className="w-full text-xs cursor-pointer font-medium"
                            >
                                <option value="">Select organization...</option>
                                {clients.map(client => (
                                    <option key={client.id} value={client.id}>{client.name}</option>
                                ))}
                            </select>
                        </div>

                        <div className="space-y-1">
                            <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Sensor Hostname *</label>
                            <input
                                type="text"
                                value={form.hostname}
                                onChange={(e) => set('hostname', e.target.value)}
                                required
                                placeholder="e.g., sensor-prod-01"
                                className="w-full text-xs"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Sensor Type *</label>
                                <select
                                    value={form.sensorType}
                                    onChange={(e) => set('sensorType', e.target.value)}
                                    className="w-full text-xs cursor-pointer font-medium"
                                >
                                    <option value="host_sensor">Host Agent</option>
                                    <option value="network_sensor">Network Sniffer</option>
                                    <option value="cloud_sensor">Cloud Connector</option>
                                </select>
                            </div>
                            <div className="space-y-1">
                                <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Software Version *</label>
                                <input
                                    type="text"
                                    value={form.softwareVersion}
                                    onChange={(e) => set('softwareVersion', e.target.value)}
                                    required
                                    placeholder="e.g., 1.0.0"
                                    className="w-full text-xs"
                                />
                            </div>
                        </div>

                        <div className="space-y-1">
                            <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Serial Number (Unique Asset Identifier) *</label>
                            <input
                                type="text"
                                value={form.serialNumber}
                                onChange={(e) => set('serialNumber', e.target.value)}
                                required
                                placeholder="e.g., SN-87162816"
                                className="w-full text-xs font-mono"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">IPv4 Address</label>
                                <input
                                    type="text"
                                    value={form.ipAddress}
                                    onChange={(e) => set('ipAddress', e.target.value)}
                                    placeholder="e.g., 192.168.1.10"
                                    className="w-full text-xs font-mono"
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Physical MAC Address</label>
                                <input
                                    type="text"
                                    value={form.macAddress}
                                    onChange={(e) => set('macAddress', e.target.value)}
                                    placeholder="e.g., 00:11:22:aa:bb:cc"
                                    className="w-full text-xs font-mono"
                                />
                            </div>
                        </div>
                    </form>
                </div>

                {/* Footer */}
                <div className="px-5 py-4 border-t border-border-primary/30 bg-bg-primary flex items-center justify-end gap-2 shrink-0">
                    <button type="button" onClick={onClose} className="px-4 py-2 border border-border-primary/50 text-text-secondary hover:text-text-primary bg-bg-secondary hover:bg-bg-tertiary transition-colors rounded-full font-bold cursor-pointer">
                        Cancel
                    </button>
                    <button 
                        type="submit" 
                        form="register-form"
                        disabled={saving}
                        className="px-5 py-2 bg-brand-teal text-white border border-brand-teal hover:bg-brand-teal/90 shadow-sm rounded-full font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                    >
                        {saving ? (
                            <>
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Provisioning...
                            </>
                        ) : (
                            <>
                                <CheckCircle className="w-3.5 h-3.5" /> Provision Sensor
                            </>
                        )}
                    </button>
                </div>
            </motion.div>
        </div>
    );
}

// ─── Sensor Modal (Specs details and quick control) ──────────────────────────

function SensorModal({ sensor, onClose, onRefresh }: { sensor: Sensor | null, onClose: () => void, onRefresh: () => Promise<void> }) {
    const router = useRouter();
    const [activeTab, setActiveTab] = useState<'overview' | 'danger'>('overview');
    const [actionLoading, setActionLoading] = useState('');
    const [detailedSensor, setDetailedSensor] = useState<Sensor | null>(null);
    const [loadingDetails, setLoadingDetails] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (sensor) {
            const fetchDetails = async () => {
                setLoadingDetails(true);
                setError('');
                try {
                    const data = await sensorsService.getOne(sensor.id);
                    setDetailedSensor(data);
                } catch (err: any) {
                    setError('Failed to fetch detailed sensor configurations.');
                } finally {
                    setLoadingDetails(false);
                }
            };
            fetchDetails();
            setActiveTab('overview');
        } else {
            setDetailedSensor(null);
        }
    }, [sensor]);

    if (!sensor) return null;

    const handleToggleStatus = async () => {
        setActionLoading('toggle');
        try {
            if (sensor.status === 'active' || sensor.status === 'online') {
                await sensorsService.disable(sensor.id);
            } else {
                await sensorsService.enable(sensor.id);
            }
            await onRefresh();
            onClose();
        } catch (err) {
            console.error('Failed to toggle sensor:', err);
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
        } catch (err) {
            console.error('Failed to delete sensor:', err);
        } finally {
            setActionLoading('');
        }
    };

    const getStatusText = (status: string) => {
        if (status === 'active' || status === 'online') return 'Online';
        if (status === 'degraded') return 'Degraded';
        return 'Offline';
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={onClose} />
            <motion.div 
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="relative w-full max-w-[500px] bg-bg-secondary border border-border-primary/50 rounded-2xl z-50 flex flex-col shadow-2xl overflow-hidden max-h-[85vh]"
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-border-primary/30 bg-bg-primary flex items-center justify-between shrink-0">
                    <div>
                        <h2 className="text-base font-bold text-brand-teal uppercase tracking-wider font-data">
                            {sensor.hostname}
                        </h2>
                        <div className="flex items-center gap-2 mt-1">
                            <Badge variant={sensor.status === 'active' || sensor.status === 'online' ? 'success' : sensor.status === 'degraded' ? 'warning' : 'danger'}>
                                {getStatusText(sensor.status)}
                            </Badge>
                            <span className="text-[10px] text-text-tertiary font-medium">·</span>
                            <span className="text-[10px] text-text-tertiary truncate max-w-[200px]">{sensor.client?.name}</span>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-1.5 hover:bg-bg-hover text-text-tertiary hover:text-text-primary rounded-lg transition-colors cursor-pointer text-xs">✕</button>
                </div>

                {/* Tabs bar */}
                <div className="px-5 bg-bg-primary border-b border-border-primary/20 flex gap-4 shrink-0">
                    {[
                        { id: 'overview', label: 'Specs Sheet', icon: Settings },
                        { id: 'danger', label: 'Danger Zone', icon: ShieldAlert }
                    ].map(t => {
                        const active = activeTab === t.id;
                        return (
                            <button
                                key={t.id}
                                onClick={() => setActiveTab(t.id as any)}
                                className={`flex items-center gap-1.5 py-3 text-xs font-semibold relative cursor-pointer transition-colors ${active ? 'text-brand-teal' : 'text-text-tertiary hover:text-text-secondary'}`}
                            >
                                <t.icon className="w-3.5 h-3.5" />
                                {t.label}
                                {active && (
                                    <motion.div 
                                        layoutId="activeSensorModalTab"
                                        className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-sage"
                                    />
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Body Content */}
                <div className="flex-1 overflow-y-auto p-5 text-xs scrollbar-none">
                    {error && (
                        <div className="mb-4 p-3 rounded-lg bg-status-critical/10 border border-status-critical/20 text-status-critical text-xs flex items-center gap-2">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    {loadingDetails ? (
                        <div className="py-12 flex flex-col items-center justify-center text-text-tertiary text-xs">
                            <RefreshCw className="w-5 h-5 animate-spin mb-2 text-brand-sage" />
                            <span>Loading configurations...</span>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {activeTab === 'overview' && detailedSensor && (
                                <div className="space-y-4 animate-fade-in">
                                    <div className="grid grid-cols-2 gap-4 bg-bg-primary/40 border border-border-primary/30 p-4 rounded-xl">
                                        <div>
                                            <p className="text-[10px] text-text-tertiary uppercase font-bold tracking-wider mb-0.5">Asset Serial</p>
                                            <p className="font-mono text-text-primary text-xs">{detailedSensor.serialNumber || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] text-text-tertiary uppercase font-bold tracking-wider mb-0.5">Sensor Type</p>
                                            <p className="text-text-primary text-xs uppercase font-medium">{detailedSensor.sensorType?.replace('_', ' ') || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] text-text-tertiary uppercase font-bold tracking-wider mb-0.5">IP Address</p>
                                            <p className="font-mono text-text-primary text-xs">{detailedSensor.ipAddress || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] text-text-tertiary uppercase font-bold tracking-wider mb-0.5">MAC Address</p>
                                            <p className="font-mono text-text-primary text-xs">{detailedSensor.macAddress || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] text-text-tertiary uppercase font-bold tracking-wider mb-0.5">Software version</p>
                                            <p className="font-mono text-text-primary text-xs">{detailedSensor.softwareVersion ? `v${detailedSensor.softwareVersion}` : '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] text-text-tertiary uppercase font-bold tracking-wider mb-0.5">Running Agent</p>
                                            <p className="font-mono text-text-primary text-xs">{detailedSensor.agentVersion ? `agent v${detailedSensor.agentVersion}` : '—'}</p>
                                        </div>
                                        <div className="col-span-2">
                                            <p className="text-[10px] text-text-tertiary uppercase font-bold tracking-wider mb-0.5">Last Seen Heartbeat</p>
                                            <p className="text-text-primary text-xs">
                                                {detailedSensor.lastHeartbeatAt ? new Date(detailedSensor.lastHeartbeatAt).toLocaleString() : 'Never'}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="pt-2 border-t border-border-primary/20">
                                        <button 
                                            onClick={() => router.push(`/sensors/${sensor.id}`)}
                                            className="btn btn-secondary w-full justify-center text-[10px] h-9 py-1 uppercase tracking-wider cursor-pointer"
                                        >
                                            <ExternalLink className="w-3.5 h-3.5 mr-1" /> View Full Telemetry Logs Dashboard
                                        </button>
                                    </div>
                                </div>
                            )}

                            {activeTab === 'danger' && (
                                <div className="space-y-4 animate-fade-in">
                                    <div className="border border-status-critical/30 bg-status-critical/5 rounded-xl p-3 text-[10px] text-text-secondary leading-relaxed">
                                        <div className="flex items-center gap-1.5 mb-1.5 font-bold text-status-critical uppercase tracking-wider">
                                            <ShieldAlert className="w-3.5 h-3.5" />
                                            <span>Fleet Node Control Warning</span>
                                        </div>
                                        Disabling a sensor prevents telemetry upload cycles, suspending ingestion rules. Deleting permanently removes all associated time-series log history and token allocations.
                                    </div>
                                    <div className="flex flex-col gap-2 pt-1">
                                        <button 
                                            type="button"
                                            onClick={handleToggleStatus}
                                            disabled={actionLoading !== ''}
                                            className={`w-full py-2 rounded-lg border font-bold transition-all text-center flex items-center justify-center gap-2 cursor-pointer ${
                                                sensor.status === 'active' || sensor.status === 'online'
                                                    ? 'border-status-warning text-status-warning hover:bg-status-warning/10' 
                                                    : 'border-status-success text-status-success hover:bg-status-success/10'
                                            }`}
                                        >
                                            <Power className="w-3.5 h-3.5" />
                                            {actionLoading === 'toggle' ? 'Saving Status...' : (sensor.status === 'active' || sensor.status === 'online' ? 'Deactivate Node Ingest' : 'Activate Node Ingest')}
                                        </button>
                                        <button 
                                            type="button"
                                            onClick={handleDelete}
                                            disabled={actionLoading !== ''}
                                            className="w-full py-2 rounded-lg border border-status-critical text-status-critical hover:bg-status-critical/10 font-bold transition-all text-center flex items-center justify-center gap-2 cursor-pointer"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            {actionLoading === 'delete' ? 'Decommissioning...' : 'Permanently Decommission Sensor'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-4 border-t border-border-primary/30 bg-bg-primary flex items-center justify-end gap-2 shrink-0">
                    <button type="button" onClick={onClose} className="px-4 py-2 border border-border-primary/50 text-text-secondary hover:text-text-primary bg-bg-secondary hover:bg-bg-tertiary transition-colors rounded-full font-bold cursor-pointer">
                        Close
                    </button>
                </div>
            </motion.div>
        </div>
    );
}

// ─── Main Sensors Page ────────────────────────────────────────────────────────

export default function SensorsPage() {
    const router = useRouter();
    const [sensors, setSensors] = useState<Sensor[]>([]);
    const [clients, setClients] = useState<Client[]>([]);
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

    // Row actions
    const [updateLoading, setUpdateLoading] = useState<number | null>(null);
    const [updateDone, setUpdateDone] = useState<number | null>(null);

    // Modals
    const [showRegisterModal, setShowRegisterModal] = useState(false);
    const [selectedSensor, setSelectedSensor] = useState<Sensor | null>(null);

    // VPS System Updates panel state
    const [showUpdates, setShowUpdates] = useState(false);
    const [vpsStatus, setVpsStatus] = useState<any>(null);
    const [vpsLoading, setVpsLoading] = useState(false);
    const [publishLoading, setPublishLoading] = useState(false);
    const [newVersionInput, setNewVersionInput] = useState('');
    const [releaseNotesInput, setReleaseNotesInput] = useState('');
    const [isMandatoryInput, setIsMandatoryInput] = useState(false);
    const [bulkUpdateLoading, setBulkUpdateLoading] = useState(false);
    const [bulkUpdateSuccess, setBulkUpdateSuccess] = useState(false);
    const [publishSuccess, setPublishSuccess] = useState(false);
    const [vpsError, setVpsError] = useState<string | null>(null);

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            const [sensorsData, statsData, clientsData] = await Promise.all([
                sensorsService.getAll(),
                sensorsService.getOverviewStats(),
                clientsService.getAll(),
            ]);
            setSensors(Array.isArray(sensorsData) ? sensorsData : sensorsData.items || []);
            setStats(statsData);
            setClients(Array.isArray(clientsData) ? clientsData : []);
        } catch (error) {
            console.error('Failed to fetch sensors data:', error);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const fetchVpsStatus = async () => {
        setVpsLoading(true);
        setVpsError(null);
        try {
            const data = await sensorsService.getVpsStatus();
            setVpsStatus(data);
            if (data.folderVersion) setNewVersionInput(data.folderVersion);
        } catch (err: any) {
            setVpsError(err.message || 'Failed to scan VPS agent build configurations.');
        } finally {
            setVpsLoading(false);
        }
    };

    const handleOpenUpdates = () => {
        setShowUpdates(true);
        fetchVpsStatus();
    };

    const handlePublishVpsUpdate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newVersionInput.trim() || publishLoading) return;
        setPublishLoading(true);
        setPublishSuccess(false);
        try {
            await sensorsService.publishVpsUpdate(newVersionInput.trim(), releaseNotesInput.trim(), isMandatoryInput);
            setPublishSuccess(true);
            setReleaseNotesInput('');
            setIsMandatoryInput(false);
            setTimeout(() => setPublishSuccess(false), 4000);
            await fetchVpsStatus();
            await fetchData();
        } catch (err: any) {
            alert(err.response?.data?.message || err.message || 'Failed to publish new release version.');
        } finally {
            setPublishLoading(false);
        }
    };

    const handleBulkOtaUpdate = async () => {
        const outdated = sensors.filter(s => s.updateAvailable);
        if (outdated.length === 0 || bulkUpdateLoading) return;
        setBulkUpdateLoading(true);
        setBulkUpdateSuccess(false);
        try {
            await Promise.all(outdated.map(s => sensorsService.triggerUpdate(s.id)));
            setBulkUpdateSuccess(true);
            setTimeout(() => setBulkUpdateSuccess(false), 5000);
            await fetchData();
        } catch (err: any) {
            alert('Failed to dispatch update signals to some sensors.');
        } finally {
            setBulkUpdateLoading(false);
        }
    };

    const handleTriggerUpdate = async (sensor: Sensor, e: React.MouseEvent) => {
        e.stopPropagation();
        if (updateLoading === sensor.id) return;
        setUpdateLoading(sensor.id);
        try {
            await sensorsService.triggerUpdate(sensor.id);
            setUpdateDone(sensor.id);
            setTimeout(() => setUpdateDone(null), 3000);
            await fetchData();
        } catch (err) {
            console.error('Failed to trigger update:', err);
        } finally {
            setUpdateLoading(null);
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

    const enrichedSensors = sensors.map(s => ({
        ...s,
        updateAvailable: s.updateAvailable || false
    }));

    const filteredSensors = enrichedSensors.filter(sensor => {
        const matchesSearch = sensor.hostname?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            sensor.ipAddress?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            sensor.serialNumber?.toLowerCase().includes(searchTerm.toLowerCase());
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

    const getStatusText = (status: string) => {
        if (status === 'active' || status === 'online') return 'Online';
        if (status === 'degraded') return 'Degraded';
        return 'Offline';
    };

    const renderSensorRow = (sensor: Sensor) => {
        const isUpdating = updateLoading === sensor.id;
        const didUpdate = updateDone === sensor.id;
        return (
            <tr 
                key={sensor.id} 
                onClick={() => setSelectedSensor(sensor)}
                className="hover:bg-bg-tertiary/50 transition-all cursor-pointer group"
            >
                {/* Status beacon */}
                <td>
                    <div className="flex items-center pl-4 py-3.5">
                        <span className="relative flex h-2 w-2 shrink-0">
                            {sensor.status === 'active' || sensor.status === 'online' ? (
                                <>
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-status-healthy opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-status-healthy"></span>
                                </>
                            ) : sensor.status === 'degraded' ? (
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-status-warning"></span>
                            ) : (
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-status-critical"></span>
                            )}
                        </span>
                        <span className="ml-2 font-semibold text-[10px] uppercase tracking-wider">
                            {getStatusText(sensor.status)}
                        </span>
                    </div>
                </td>

                {/* Hostname & Version */}
                <td>
                    <div>
                        <div className="font-bold text-text-primary text-sm group-hover:text-brand-teal transition-colors flex items-center gap-1.5">
                            {sensor.hostname}
                            {sensor.updateAvailable && (
                                <span className="text-[8px] font-bold bg-status-warning/15 text-status-warning border border-status-warning/25 px-1.5 py-0.5 rounded tracking-wide leading-none uppercase">UPDATE REQUIRED</span>
                            )}
                        </div>
                        <div className="text-[10px] text-text-tertiary font-mono block mt-0.5">
                            {sensor.agentVersion ? `agent v${sensor.agentVersion}` : sensor.softwareVersion ? `v${sensor.softwareVersion}` : 'v1.0.0'}
                        </div>
                    </div>
                </td>

                {/* Sensor Type */}
                <td>
                    <span className="flex items-center gap-1 px-2 py-0.5 text-[9px] font-bold text-brand-sage bg-brand-sage/5 border border-brand-sage/20 rounded uppercase tracking-wider w-fit leading-none">
                        <Server className="w-3 h-3 text-brand-sage" />
                        {sensor.sensorType?.replace('_', ' ')}
                    </span>
                </td>

                {/* Client workspace */}
                {viewMode === 'list' && (
                    <td>
                        <span className="font-semibold text-text-primary">{sensor.client?.name ?? 'Global Fleet'}</span>
                    </td>
                )}

                {/* Networks (IP / MAC) */}
                <td>
                    <div className="font-mono text-[10px] text-text-secondary">
                        <div>{sensor.ipAddress || '—'}</div>
                        <div className="text-text-tertiary">{sensor.macAddress || '—'}</div>
                    </div>
                </td>

                {/* Heartbeat time */}
                <td>
                    <span className="text-[10px] font-mono text-text-secondary">
                        {sensor.lastHeartbeatAt ? new Date(sensor.lastHeartbeatAt).toLocaleString() : 'Never'}
                    </span>
                </td>

                {/* Action buttons */}
                <td onClick={e => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1 pr-4">
                        {sensor.agentVersion && sensor.updateAvailable && (
                            <button
                                onClick={e => handleTriggerUpdate(sensor, e)}
                                disabled={isUpdating || didUpdate}
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                    didUpdate ? 'text-status-success bg-emerald-500/10' : 'text-text-secondary hover:text-brand-teal hover:bg-brand-teal/5'
                                }`}
                                title={didUpdate ? 'OTA Signal Dispatched' : 'Trigger OTA agent update'}
                            >
                                {isUpdating ? (
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : didUpdate ? (
                                    <Check className="w-3.5 h-3.5" />
                                ) : (
                                    <Zap className="w-3.5 h-3.5" />
                                )}
                            </button>
                        )}
                        <button
                            onClick={() => setSelectedSensor(sensor)}
                            className="p-1.5 text-text-secondary hover:text-brand-teal hover:bg-brand-teal/5 rounded-lg transition-colors cursor-pointer"
                            title="Configure Node Settings"
                        >
                            <Settings className="w-4 h-4" />
                        </button>
                    </div>
                </td>
            </tr>
        );
    };

    return (
        <div className="space-y-6 pb-16">
            <AnimatePresence>
                {showRegisterModal && (
                    <RegisterSensorModal 
                        clients={clients} 
                        onClose={() => setShowRegisterModal(false)} 
                        onRefresh={fetchData} 
                    />
                )}
                {selectedSensor && (
                    <SensorModal 
                        sensor={selectedSensor}
                        onClose={() => setSelectedSensor(null)}
                        onRefresh={fetchData}
                    />
                )}
            </AnimatePresence>

            {/* Title & Metadata Stats Ticker */}
            <div className="flex flex-col gap-2.5">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-display font-medium tracking-tight text-brand-teal">
                            Sensor Grid Fleet
                        </h1>
                        <p className="text-xs text-text-tertiary mt-0.5">
                            Provision security agents, execute remote upgrades, and verify workspace telemetry links.
                        </p>
                    </div>

                    {/* View Controls */}
                    <div className="flex items-center gap-2">
                        <div className="flex bg-bg-secondary border border-border-primary/40 rounded-lg p-0.5 shrink-0">
                            <button
                                onClick={() => setViewMode('list')}
                                className={`px-2.5 py-1 text-[10px] font-bold rounded-md uppercase tracking-wider cursor-pointer transition-colors ${viewMode === 'list' ? 'bg-brand-teal text-white shadow-sm' : 'text-text-tertiary hover:text-text-secondary'}`}
                            >
                                Flat List
                            </button>
                            <button
                                onClick={() => setViewMode('grouped')}
                                className={`px-2.5 py-1 text-[10px] font-bold rounded-md uppercase tracking-wider cursor-pointer transition-colors ${viewMode === 'grouped' ? 'bg-brand-teal text-white shadow-sm' : 'text-text-tertiary hover:text-text-secondary'}`}
                            >
                                Workspaces
                            </button>
                        </div>
                        
                        <button
                            onClick={handleOpenUpdates}
                            className="btn btn-sm btn-secondary flex items-center gap-1 text-[10px] h-7 px-3 uppercase tracking-wider relative border-border-primary/40 text-brand-sage cursor-pointer"
                        >
                            <Zap className="w-3 h-3" /> System Updates
                            {enrichedSensors.some(s => s.updateAvailable) && (
                                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-status-warning rounded-full animate-pulse" />
                            )}
                        </button>

                        <button 
                            onClick={() => setShowRegisterModal(true)} 
                            className="btn btn-sm btn-primary flex items-center gap-1 text-[10px] h-7 px-3 uppercase tracking-wider cursor-pointer shadow-sm"
                        >
                            <Plus className="w-3 h-3" /> Provision Sensor
                        </button>
                    </div>
                </div>

                {/* Inline Stats Ticker Bar */}
                {!loading && stats && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-text-secondary font-medium pt-1 border-t border-border-primary/20">
                        <span className="flex items-center gap-1.5">
                            <Radio className="w-3.5 h-3.5 text-brand-teal animate-pulse" />
                            Active Fleet: <strong className="text-text-primary">{stats.total || 0}</strong>
                            <span className="text-text-tertiary font-normal">
                                ({stats.online || 0} online · {stats.degraded || 0} degraded · {stats.offline || 0} offline)
                            </span>
                        </span>
                        <span className="text-text-tertiary font-normal select-none">•</span>
                        <span className="flex items-center gap-1.5">
                            <Cpu className="w-3.5 h-3.5 text-brand-sage" />
                            Hosts: <strong className="text-text-primary">{stats.byType?.host || 0}</strong>
                        </span>
                        <span className="text-text-tertiary font-normal select-none">•</span>
                        <span className="flex items-center gap-1.5">
                            <Network className="w-3.5 h-3.5 text-brand-teal" />
                            Networks: <strong className="text-text-primary">{stats.byType?.network || 0}</strong>
                        </span>
                    </div>
                )}
            </div>

            {/* Compacted Non-Stacking Filters toolbar */}
            <div className="flex flex-row items-center gap-3 justify-between bg-bg-secondary/40 border border-border-primary/40 rounded-xl p-2 shadow-sm backdrop-blur-md overflow-x-auto scrollbar-none">
                {/* Search */}
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-tertiary" />
                    <input
                        value={searchTerm} 
                        onChange={e => setSearchTerm(e.target.value)}
                        placeholder="Search hostname, IP, serial…"
                        className="w-full bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg pl-8 pr-2.5 py-1 text-xs outline-none focus:border-brand-sage focus:bg-bg-primary transition-all placeholder-text-tertiary"
                    />
                </div>

                {/* Dropdowns & Action Button inline */}
                <div className="flex flex-row items-center gap-2 shrink-0">
                    <select 
                        value={filterClient} 
                        onChange={e => setFilterClient(e.target.value)}
                        className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                    >
                        <option value="">All Organizations</option>
                        {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>

                    <select 
                        value={filterStatus} 
                        onChange={e => setFilterStatus(e.target.value)}
                        className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                    >
                        <option value="">All Statuses</option>
                        <option value="active">Online</option>
                        <option value="degraded">Degraded</option>
                        <option value="inactive">Offline</option>
                    </select>

                    <select 
                        value={filterType} 
                        onChange={e => setFilterType(e.target.value)}
                        className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                    >
                        <option value="">All Types</option>
                        {sensorTypes.map(t => <option key={t} value={t}>{t?.replace('_', ' ')}</option>)}
                    </select>

                    <button 
                        onClick={fetchData} 
                        className="p-1.5 rounded-lg border border-border-primary/30 hover:bg-bg-hover hover:text-brand-teal text-text-secondary transition-colors cursor-pointer"
                        title="Refresh Sensors List"
                    >
                        <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                </div>
            </div>

            {/* System Updates Modal */}
            <AnimatePresence>
                {showUpdates && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowUpdates(false)} />
                        
                        <motion.div 
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            className="relative w-full max-w-[640px] bg-bg-secondary border border-border-primary/50 rounded-2xl z-50 flex flex-col shadow-2xl overflow-hidden max-h-[85vh]"
                        >
                            {/* Modal Header */}
                            <div className="flex items-center justify-between px-5 py-4 border-b border-border-primary/30 bg-bg-primary shrink-0">
                                <div className="flex items-center gap-2.5">
                                    <div className="p-1.5 bg-brand-teal/10 rounded-lg text-brand-teal">
                                        <Zap className="w-4 h-4" />
                                    </div>
                                    <div>
                                        <h2 className="text-base font-bold text-brand-teal uppercase tracking-wider font-data">System Updates</h2>
                                        <p className="text-[10px] text-text-tertiary mt-0.5">Manage compiled binary releases and Over-the-Air upgrades</p>
                                    </div>
                                </div>
                                <button onClick={() => setShowUpdates(false)} className="p-1.5 hover:bg-bg-hover text-text-tertiary hover:text-text-primary rounded-lg transition-colors cursor-pointer text-xs">✕</button>
                            </div>

                            {/* Modal Body — Scrollable */}
                            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs scrollbar-none">
                                {vpsLoading ? (
                                    <div className="flex flex-col items-center justify-center py-12 gap-2">
                                        <RefreshCw className="w-6 h-6 animate-spin text-brand-sage" />
                                        <span className="text-text-tertiary">Scanning VPS directories &amp; computing checksums…</span>
                                    </div>
                                ) : vpsError ? (
                                    <div className="flex items-start gap-2.5 p-4 bg-status-critical/10 border border-status-critical/20 rounded-xl text-status-critical">
                                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                        <div>
                                            <p className="font-bold uppercase tracking-wider text-[10px]">VPS Scan Error</p>
                                            <p className="mt-0.5">{vpsError}</p>
                                            <button onClick={fetchVpsStatus} className="mt-2 text-[10px] px-2.5 py-1 rounded-full bg-status-critical/10 border border-status-critical/20 text-status-critical hover:bg-status-critical/20 transition-all font-semibold">Retry Scan</button>
                                        </div>
                                    </div>
                                ) : vpsStatus ? (
                                    <>
                                        {/* Mismatch Alert */}
                                        {vpsStatus.differs && (
                                            <div className="flex items-start gap-2.5 p-3.5 bg-status-warning/10 border border-status-warning/20 rounded-xl text-status-warning">
                                                <Zap className="w-4 h-4 shrink-0 mt-0.5" />
                                                <div>
                                                    <p className="font-bold uppercase tracking-wider text-[10px]">New Agent Build Detected on VPS</p>
                                                    <p className="mt-0.5 leading-relaxed text-[11px]">
                                                        The compiled <code className="bg-black/30 px-1 py-0.5 rounded font-mono font-bold text-text-primary">PulseAgent.exe</code> checksum does not match the active database release. Publish the release to enable OTA triggers.
                                                    </p>
                                                </div>
                                            </div>
                                        )}

                                        {/* VPS File vs Active Release side-by-side */}
                                        <div className="grid grid-cols-2 gap-4">
                                            {/* Compiled on VPS */}
                                            <div className="p-4 bg-bg-primary/40 border border-border-primary/30 rounded-xl space-y-2">
                                                <p className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider pb-1.5 border-b border-border-primary/20">Compiled on VPS</p>
                                                {vpsStatus.exists ? (
                                                    <div className="space-y-1.5">
                                                        {[
                                                            ['File Name', 'PulseAgent.exe'],
                                                            ['Folder Version', vpsStatus.folderVersion ?? '—'],
                                                            ['File Size', `${(vpsStatus.size / (1024 * 1024)).toFixed(2)} MB`],
                                                            ['Modified At', new Date(vpsStatus.modifiedAt).toLocaleString()],
                                                        ].map(([k, v]) => (
                                                            <div key={k} className="flex justify-between text-[11px]">
                                                                <span className="text-text-tertiary">{k}:</span>
                                                                <span className="text-text-primary font-medium font-mono">{v}</span>
                                                            </div>
                                                        ))}
                                                        <div className="pt-2 border-t border-border-primary/20">
                                                            <p className="text-[9px] text-text-tertiary mb-0.5">SHA-256 CHECKSUM:</p>
                                                            <code className="text-[9px] break-all font-mono text-brand-sage">{vpsStatus.checksum}</code>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="text-status-critical leading-relaxed">
                                                        Agent binary not found in path:<br />
                                                        <code className="text-[10px] block mt-1 break-all bg-black/20 p-1.5 rounded font-mono">{vpsStatus.baseDir}</code>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Active Database Release */}
                                            <div className="p-4 bg-bg-primary/40 border border-border-primary/30 rounded-xl space-y-2">
                                                <p className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider pb-1.5 border-b border-border-primary/20">Active DB Release</p>
                                                {vpsStatus.activeRelease ? (
                                                    <div className="space-y-1.5">
                                                        {[
                                                            ['Active Version', vpsStatus.activeRelease.version],
                                                            ['Storage Path', vpsStatus.activeRelease.storagePath],
                                                            ['Activated At', new Date(vpsStatus.activeRelease.updatedAt).toLocaleString()],
                                                        ].map(([k, v]) => (
                                                            <div key={k} className="flex justify-between text-[11px] gap-2">
                                                                <span className="text-text-tertiary shrink-0">{k}:</span>
                                                                <span className="text-text-primary font-mono text-right break-all">{v}</span>
                                                            </div>
                                                        ))}
                                                        <div className="flex justify-between items-center text-[11px] pt-1.5 border-t border-border-primary/20">
                                                            <span className="text-text-tertiary">Posture:</span>
                                                            <Badge variant={vpsStatus.differs ? 'warning' : 'success'}>
                                                                {vpsStatus.differs ? 'Pending Upgrade' : 'Synchronized'}
                                                            </Badge>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <p className="text-text-tertiary italic">No active release registered in the database yet.</p>
                                                )}
                                            </div>
                                        </div>

                                        {/* Publish Form */}
                                        {vpsStatus.exists && (
                                            <div className="p-4 bg-brand-teal/5 border border-brand-teal/20 rounded-xl space-y-3">
                                                <div>
                                                    <p className="text-xs font-bold text-text-primary">Publish Compiled Release</p>
                                                    <p className="text-[10px] text-text-secondary leading-relaxed mt-0.5">
                                                        Registers the compiled binary as the active system release. Outdated fleet nodes will show updates required flags.
                                                    </p>
                                                </div>

                                                {publishSuccess && (
                                                    <div className="flex items-center gap-1.5 px-3 py-1.5 bg-status-success/10 border border-status-success/20 rounded-lg text-status-success font-semibold">
                                                        <CheckCircle className="w-3.5 h-3.5" />
                                                        <span>New SemVer release published successfully!</span>
                                                    </div>
                                                )}

                                                <form onSubmit={handlePublishVpsUpdate} className="space-y-3">
                                                    <div className="flex gap-3">
                                                        <div className="flex-1 space-y-1">
                                                            <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Release SemVer String *</label>
                                                            <input
                                                                type="text"
                                                                value={newVersionInput}
                                                                onChange={e => setNewVersionInput(e.target.value)}
                                                                placeholder="e.g., 1.1.0"
                                                                className="w-full font-mono text-xs bg-black/20 border border-border-primary/30 rounded px-2.5 py-1 text-text-primary"
                                                                required
                                                            />
                                                        </div>
                                                        <div className="flex items-end pb-0.5">
                                                            <button
                                                                type="submit"
                                                                disabled={publishLoading}
                                                                className="btn btn-primary h-8 px-4 font-bold text-xs uppercase tracking-wider cursor-pointer shrink-0 disabled:opacity-60 flex items-center gap-1.5"
                                                            >
                                                                {publishLoading ? (
                                                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                                                ) : (
                                                                    <Shield className="w-3.5 h-3.5" />
                                                                )}
                                                                Publish Release
                                                            </button>
                                                        </div>
                                                    </div>
                                                    
                                                    <div className="space-y-1">
                                                        <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Release Notes / Changelog</label>
                                                        <textarea
                                                            value={releaseNotesInput}
                                                            onChange={e => setReleaseNotesInput(e.target.value)}
                                                            placeholder="Describe key changes, fixes, and improvements in this build..."
                                                            className="w-full text-xs bg-black/20 border border-border-primary/30 rounded px-2.5 py-1 text-text-primary resize-none"
                                                            rows={2}
                                                        />
                                                    </div>

                                                    <div className="flex items-center gap-2 py-0.5">
                                                        <input
                                                            type="checkbox"
                                                            id="isMandatory"
                                                            checked={isMandatoryInput}
                                                            onChange={e => setIsMandatoryInput(e.target.checked)}
                                                            className="w-3.5 h-3.5 rounded bg-black/20 border-border-primary/30 accent-brand-teal"
                                                        />
                                                        <label htmlFor="isMandatory" className="text-[10px] font-bold text-text-secondary uppercase tracking-wider cursor-pointer select-none">
                                                            Mark as Mandatory Security Upgrade (Forces update on all agents)
                                                        </label>
                                                    </div>
                                                </form>
                                            </div>
                                        )}

                                        {/* Sensor Version Matrix */}
                                        <div className="border-t border-border-primary/20 pt-4 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <div>
                                                    <p className="text-xs font-bold text-text-primary">Fleet Agent Upgrades Status</p>
                                                    <p className="text-[10px] text-text-tertiary mt-0.5">
                                                        {enrichedSensors.filter(s => s.updateAvailable).length} of {enrichedSensors.filter(s => s.agentVersion).length} active nodes require upgrade.
                                                    </p>
                                                </div>
                                                {enrichedSensors.some(s => s.updateAvailable) && (
                                                    <button
                                                        onClick={handleBulkOtaUpdate}
                                                        disabled={bulkUpdateLoading || bulkUpdateSuccess}
                                                        className="btn btn-xs btn-secondary flex items-center gap-1 text-[10px] h-7 px-3 uppercase tracking-wider cursor-pointer"
                                                        style={{ color: bulkUpdateSuccess ? '#67C090' : '#F59E0B' }}
                                                    >
                                                        {bulkUpdateLoading ? (
                                                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                                        ) : bulkUpdateSuccess ? (
                                                            <Check className="w-3.5 h-3.5" />
                                                        ) : (
                                                            <Zap className="w-3.5 h-3.5" />
                                                        )}
                                                        {bulkUpdateSuccess ? 'OTA Scheduled' : 'Bulk Upgrade Fleet'}
                                                    </button>
                                                )}
                                            </div>

                                            {bulkUpdateSuccess && (
                                                <div className="flex items-center gap-1.5 px-3 py-1.5 bg-status-success/10 border border-status-success/20 rounded-lg text-status-success font-semibold">
                                                    <CheckCircle className="w-3.5 h-3.5" />
                                                    <span>OTA signals dispatched to all pending agents!</span>
                                                </div>
                                            )}

                                            {enrichedSensors.filter(s => s.agentVersion).length === 0 ? (
                                                <p className="text-center py-6 text-text-tertiary italic">No active agents reporting telemetry found in fleet registry.</p>
                                            ) : (
                                                <div className="max-h-[160px] overflow-y-auto border border-border-primary/30 rounded-xl bg-black/15 scrollbar-none">
                                                    <table className="w-full text-left text-[11px]">
                                                        <thead>
                                                            <tr className="border-b border-border-primary/30 bg-bg-primary/50 text-[10px] font-bold text-text-tertiary uppercase tracking-wider">
                                                                <th className="px-3 py-2">Workspace</th>
                                                                <th className="px-3 py-2">Hostname</th>
                                                                <th className="px-3 py-2">Agent Version</th>
                                                                <th className="px-3 py-2">State</th>
                                                                <th className="px-3 py-2 text-right">Actions</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-border-primary/10">
                                                            {enrichedSensors.filter(s => s.agentVersion).map(sensor => {
                                                                const isUpd = updateLoading === sensor.id;
                                                                const didUpd = updateDone === sensor.id;
                                                                return (
                                                                    <tr key={sensor.id} className="hover:bg-bg-tertiary/20">
                                                                        <td className="px-3 py-1.5 text-text-tertiary truncate max-w-[120px]">{sensor.client?.name ?? '—'}</td>
                                                                        <td className="px-3 py-1.5 font-bold text-text-primary">{sensor.hostname}</td>
                                                                        <td className="px-3 py-1.5 font-mono text-text-secondary">{sensor.agentVersion}</td>
                                                                        <td className="px-3 py-1.5">
                                                                            {sensor.updateAvailable ? (
                                                                                <span className="px-1.5 py-0.5 rounded text-[8px] font-bold text-status-warning bg-status-warning/10 border border-status-warning/20 uppercase tracking-wide">Outdated</span>
                                                                            ) : (
                                                                                <span className="px-1.5 py-0.5 rounded text-[8px] font-bold text-status-success bg-status-success/10 border border-status-success/20 uppercase tracking-wide">Current</span>
                                                                            )}
                                                                        </td>
                                                                        <td className="px-3 py-1.5 text-right">
                                                                            {sensor.updateAvailable ? (
                                                                                <button
                                                                                    onClick={e => handleTriggerUpdate(sensor, e)}
                                                                                    disabled={isUpd || didUpd}
                                                                                    className={`px-2 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                                                                                        didUpd ? 'border-status-success text-status-success bg-status-success/5' : 'border-brand-teal/40 text-brand-teal bg-brand-teal/5 hover:bg-brand-teal/15'
                                                                                    }`}
                                                                                >
                                                                                    {isUpd ? 'Queuing…' : didUpd ? 'Queued ✓' : 'Upgrade'}
                                                                                </button>
                                                                            ) : (
                                                                                <span className="text-text-tertiary select-none">—</span>
                                                                            )}
                                                                        </td>
                                                                    </tr>
                                                                );
                                                            })}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            )}
                                        </div>
                                    </>
                                ) : (
                                    <div className="text-center py-8 text-text-tertiary italic">Scan directory using the options below to read VPS status.</div>
                                )}
                            </div>

                            {/* Modal Footer */}
                            <div className="px-5 py-4 border-t border-border-primary/30 bg-bg-primary shrink-0 flex items-center justify-between">
                                <button
                                    onClick={fetchVpsStatus}
                                    disabled={vpsLoading}
                                    className="btn btn-sm btn-secondary flex items-center gap-1.5 text-xs h-8 px-4 cursor-pointer disabled:opacity-60 font-semibold uppercase tracking-wider"
                                >
                                    <RefreshCw className={`w-3.5 h-3.5 ${vpsLoading ? 'animate-spin' : ''}`} />
                                    Scan VPS Directory
                                </button>
                                <button onClick={() => setShowUpdates(false)} className="btn btn-sm btn-secondary text-xs h-8 px-4 font-bold uppercase tracking-wider cursor-pointer">
                                    Close
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* High Density Fleet Table */}
            <motion.div 
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="card overflow-hidden border border-border-primary/45 shadow-sm"
            >
                {loading ? (
                    <div className="p-16 flex items-center justify-center text-text-tertiary text-xs">
                        <RefreshCw className="w-4 h-4 animate-spin mr-3 text-brand-sage" /> Loading security grid sensor registry...
                    </div>
                ) : filteredSensors.length === 0 ? (
                    <div className="p-16 flex flex-col items-center justify-center text-center">
                        <Radio className="w-10 h-10 mb-3.5 opacity-25 text-brand-sage animate-pulse" />
                        <h4 className="text-sm font-bold text-text-secondary">No registered sensors found</h4>
                        <p className="text-xs text-text-tertiary mt-0.5">Verify filter selections or register a new physical/virtual sensor agent.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                            <thead>
                                <tr className="bg-brand-teal text-white border-b border-border-primary/30">
                                    <th className="pl-6 py-3.5 text-xs font-bold uppercase tracking-wider text-white">Status Status</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Hostname &amp; Version</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Agent Type</th>
                                    {viewMode === 'list' && (
                                        <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Workspace Organization</th>
                                    )}
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Network IP / MAC Address</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Last Seen Heartbeat</th>
                                    <th className="pr-6 py-3.5 text-right text-xs font-bold uppercase tracking-wider text-white">Actions</th>
                                </tr>
                            </thead>
                            
                            {viewMode === 'list' ? (
                                <tbody className="divide-y divide-border-primary/20 text-xs bg-bg-secondary">
                                    {filteredSensors.map(renderSensorRow)}
                                </tbody>
                            ) : (
                                Object.entries(groupedSensors).map(([clientId, group]) => (
                                    <tbody key={clientId} className="divide-y divide-border-primary/10 text-xs bg-bg-secondary">
                                        <tr 
                                            onClick={(e) => toggleGroup(clientId, e)} 
                                            className="bg-bg-primary/35 hover:bg-bg-tertiary/40 transition-colors cursor-pointer"
                                        >
                                            <td colSpan={7} className="py-3 px-6">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-2.5">
                                                        <div className="p-1 rounded-md bg-bg-secondary border border-border-primary/30 text-brand-teal">
                                                            <Radio className="w-3.5 h-3.5" />
                                                        </div>
                                                        <span className="font-bold text-text-primary text-sm">{group.name}</span>
                                                        <span className="text-[10px] font-bold text-brand-sage bg-brand-sage/5 border border-brand-sage/20 px-2 py-0.5 rounded-full uppercase tracking-wider">
                                                            {group.sensors.length} nodes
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
            </motion.div>
        </div>
    );
}
