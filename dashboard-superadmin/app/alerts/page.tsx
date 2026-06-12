'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { 
    AlertTriangle, Search, ChevronDown, ChevronRight, Activity, 
    ShieldAlert, CheckCircle, Trash2, Download, RefreshCw, 
    Building2, Check, Shield, CircleAlert, Eye, SlidersHorizontal
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { alertsService, clientsService } from '@/lib/api-services';
import { AlertDetailsModal } from '@/components/AlertDetailsModal';

interface Alert {
    id: number;
    title: string;
    description: string;
    severity: string;
    currentState: string;
    detectedAt: string;
    client: { id: string; name: string };
    sensor: { id: string; hostname: string };
    rawData?: string;
    context?: any;
}

interface Client {
    id: string;
    name: string;
}

const cleanDescription = (desc: string) => {
    if (!desc) return '';
    return desc
        .replace(/[#*`\-]/g, '') // remove markdown characters
        .replace(/\n+/g, ' ') // convert newlines to space
        .replace(/\s+/g, ' ') // convert multiple spaces to single
        .trim();
};

export default function AlertsPage() {
    const [alerts, setAlerts] = useState<Alert[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [clients, setClients] = useState<Client[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [viewMode, setViewMode] = useState<'list' | 'grouped'>('list');

    // Filters
    const [searchTerm, setSearchTerm] = useState('');
    const [filterClient, setFilterClient] = useState('');
    const [filterSeverity, setFilterSeverity] = useState('');
    const [filterStatus, setFilterStatus] = useState('');

    // Expanded groups for grouped view
    const [expandedClients, setExpandedClients] = useState<Set<string>>(new Set());

    // Modal and selection state
    const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);
    const [showModal, setShowModal] = useState(false);
    const [selectedAlerts, setSelectedAlerts] = useState<Set<number>>(new Set());
    const [bulkStatus, setBulkStatus] = useState('');
    const [bulkUpdating, setBulkUpdating] = useState(false);
    const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);

    const fetchData = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const [alertsData, statsData, clientsData] = await Promise.all([
                alertsService.getAll({ limit: 100 }), // Get last 100 alerts
                alertsService.getStats(),
                clientsService.getAll(),
            ]);
            setAlerts(alertsData.items || []);
            setStats(statsData);
            setClients(Array.isArray(clientsData) ? clientsData : []);
        } catch (err: any) {
            console.error('Failed to fetch alerts data:', err);
            setError('Failed to fetch platform threat alerts registry.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const exportCSV = () => {
        const header = ['ID', 'Title', 'Severity', 'Status', 'Organization', 'Sensor', 'Detected At'];
        const rows = filteredAlerts.map(a => [
            a.id,
            `"${a.title?.replace(/"/g, '""') ?? ''}"`,
            a.severity,
            a.currentState,
            a.client?.name ?? '',
            a.sensor?.hostname ?? '',
            new Date(a.detectedAt).toISOString(),
        ]);
        const csv = [header, ...rows].map(r => r.join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `alerts_${new Date().toISOString().split('T')[0]}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleRowClick = (alert: Alert) => {
        setSelectedAlert(alert);
        setShowModal(true);
    };

    const handleUpdateAlert = async (alertId: number, updates: any) => {
        try {
            setActionLoadingId(alertId);
            await alertsService.update(alertId, updates);
            // Quick update in local state for speed
            setAlerts(prev => prev.map(a => a.id === alertId ? { ...a, ...updates } : a));
            // Trigger refresh for stats in background
            alertsService.getStats().then(setStats).catch(console.error);
        } catch (err) {
            console.error('Failed to update alert state:', err);
        } finally {
            setActionLoadingId(null);
        }
    };

    const handleDeleteAlert = async (alertId: number) => {
        if (!confirm('Are you sure you want to permanently delete this alert?')) return;
        try {
            setActionLoadingId(alertId);
            await alertsService.delete(alertId);
            setAlerts(prev => prev.filter(a => a.id !== alertId));
            setSelectedAlerts(prev => {
                const next = new Set(prev);
                next.delete(alertId);
                return next;
            });
            alertsService.getStats().then(setStats).catch(console.error);
        } catch (err) {
            console.error('Failed to delete alert:', err);
        } finally {
            setActionLoadingId(null);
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

    const toggleAlertSelection = (alertId: number, e: React.MouseEvent) => {
        e.stopPropagation();
        const newSelected = new Set(selectedAlerts);
        if (newSelected.has(alertId)) {
            newSelected.delete(alertId);
        } else {
            newSelected.add(alertId);
        }
        setSelectedAlerts(newSelected);
    };

    const toggleSelectAll = () => {
        if (selectedAlerts.size === filteredAlerts.length && filteredAlerts.length > 0) {
            setSelectedAlerts(new Set());
        } else {
            setSelectedAlerts(new Set(filteredAlerts.map(a => a.id)));
        }
    };

    const toggleGroupSelectAll = (groupId: string, alertsInGroup: Alert[], e: React.MouseEvent) => {
        e.stopPropagation();
        const newSelected = new Set(selectedAlerts);
        const allSelected = alertsInGroup.every(a => newSelected.has(a.id));
        
        alertsInGroup.forEach(a => {
            if (allSelected) {
                newSelected.delete(a.id);
            } else {
                newSelected.add(a.id);
            }
        });
        setSelectedAlerts(newSelected);
    };

    const handleBulkStatusUpdate = async () => {
        if (!bulkStatus || selectedAlerts.size === 0) return;

        setBulkUpdating(true);
        try {
            const idsArray = Array.from(selectedAlerts);
            await alertsService.bulkUpdate(
                idsArray,
                { currentState: bulkStatus }
            );
            // Refresh
            setSelectedAlerts(new Set());
            setBulkStatus('');
            await fetchData();
        } catch (error) {
            console.error('Failed to bulk update alerts:', error);
            setError('Failed to apply bulk actions update.');
        } finally {
            setBulkUpdating(false);
        }
    };

    // Client side filter computation
    const filteredAlerts = useMemo(() => {
        return alerts.filter(alert => {
            const matchesSearch = 
                alert.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                alert.description?.toLowerCase().includes(searchTerm.toLowerCase());
            const matchesClient = !filterClient || alert.client?.id === filterClient;
            const matchesSeverity = !filterSeverity || alert.severity?.toLowerCase() === filterSeverity.toLowerCase();
            const matchesStatus = !filterStatus || alert.currentState?.toLowerCase() === filterStatus.toLowerCase();
            return matchesSearch && matchesClient && matchesSeverity && matchesStatus;
        });
    }, [alerts, searchTerm, filterClient, filterSeverity, filterStatus]);

    // Group alerts by client
    const groupedAlerts = useMemo(() => {
        return filteredAlerts.reduce((acc, alert) => {
            const clientId = alert.client?.id || 'unknown';
            const clientName = alert.client?.name || 'Unknown Client';
            if (!acc[clientId]) {
                acc[clientId] = { name: clientName, alerts: [] };
            }
            acc[clientId].alerts.push(alert);
            return acc;
        }, {} as Record<string, { name: string, alerts: Alert[] }>);
    }, [filteredAlerts]);

    // Severity mapping helper for statistics
    const severityStatsMap = useMemo(() => {
        const statsObj = { critical: 0, high: 0, medium: 0, low: 0 };
        if (stats?.bySeverity) {
            stats.bySeverity.forEach((s: any) => {
                const sev = s.alert_severity?.toLowerCase();
                const cnt = parseInt(s.count, 10) || 0;
                if (sev in statsObj) {
                    statsObj[sev as keyof typeof statsObj] = cnt;
                }
            });
        }
        return statsObj;
    }, [stats]);

    const getSeverityBadgeVariant = (severity: string) => {
        const s = severity?.toLowerCase();
        if (s === 'critical') return 'danger';
        if (s === 'high' || s === 'medium') return 'warning';
        return 'success';
    };

    const getSeverityColor = (severity: string) => {
        const s = severity?.toLowerCase();
        if (s === 'critical') return 'var(--status-critical, #dc2626)';
        if (s === 'high') return 'var(--status-warning, #d97706)';
        if (s === 'medium') return '#EAB308'; // Yellow
        if (s === 'low') return 'var(--status-success, #059669)';
        return 'transparent';
    };

    const getStatusLabel = (status: string) => {
        return (status || '').toLowerCase().replace('_', ' ');
    };

    const containerVariants = {
        hidden: { opacity: 0 },
        show: {
            opacity: 1,
            transition: { staggerChildren: 0.04 }
        }
    };

    const itemVariants = {
        hidden: { y: 8, opacity: 0 },
        show: { y: 0, opacity: 1, transition: { type: 'spring', stiffness: 140, damping: 18 } }
    };

    return (
        <motion.div 
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="space-y-6 pb-16"
        >
            <AlertDetailsModal
                alert={selectedAlert}
                isOpen={showModal}
                onClose={() => {
                    setShowModal(false);
                    setSelectedAlert(null);
                }}
                onUpdate={handleUpdateAlert}
                onDelete={handleDeleteAlert}
            />

            {/* Title & Stats Ticker */}
            <motion.div variants={itemVariants} className="flex flex-col gap-2.5">
                <div className="flex flex-row items-center justify-between">
                    <div>
                        <h1 className="text-3xl font-display font-medium tracking-tight text-brand-teal">
                            Threat Alerts Registry
                        </h1>
                        <p className="text-xs text-text-tertiary mt-0.5">
                            Cross-tenant security incidents database, telemetry triggers, and mitigation center.
                        </p>
                    </div>
                </div>

                {/* Inline Stats Ticker Row */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-text-secondary font-medium pt-1 border-t border-border-primary/20">
                    <span className="flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5 text-brand-teal animate-pulse" />
                        Status: <strong className="text-text-primary uppercase tracking-wide">Threat Monitoring Active</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>
                    
                    <span className="flex items-center gap-1.5">
                        <CircleAlert className="w-3.5 h-3.5 text-status-critical" />
                        Critical: <strong className="text-status-critical">{severityStatsMap.critical}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>

                    <span className="flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-status-warning" />
                        High/Medium: <strong className="text-status-warning">{severityStatsMap.high + severityStatsMap.medium}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>

                    <span className="flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-status-success" />
                        Low: <strong className="text-status-success">{severityStatsMap.low}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>

                    <span className="flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-brand-sage" />
                        Active Sites: <strong className="text-text-primary">{clients.length}</strong>
                    </span>
                </div>
            </motion.div>

            {/* Translucent Single-Line Toolbar */}
            <motion.div variants={itemVariants} className="flex flex-row items-center gap-3 justify-between bg-bg-secondary/40 border border-border-primary/40 rounded-xl p-2 shadow-sm backdrop-blur-md overflow-x-auto scrollbar-none min-h-[46px]">
                <AnimatePresence mode="wait">
                    {selectedAlerts.size === 0 ? (
                        <motion.div 
                            key="filters"
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 4 }}
                            transition={{ duration: 0.12 }}
                            className="flex items-center justify-between w-full gap-3"
                        >
                            {/* Search bar */}
                            <div className="relative flex-1 min-w-[180px] max-w-xs">
                                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-tertiary" />
                                <input
                                    value={searchTerm} 
                                    onChange={e => setSearchTerm(e.target.value)}
                                    placeholder="Search details..."
                                    className="w-full bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg pl-8 pr-2.5 py-1 text-xs outline-none focus:border-brand-sage focus:bg-bg-primary transition-all placeholder-text-tertiary"
                                />
                            </div>

                            {/* Dropdowns & action icons */}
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
                                    value={filterSeverity} 
                                    onChange={e => setFilterSeverity(e.target.value)}
                                    className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                                >
                                    <option value="">All Severities</option>
                                    <option value="critical">Critical</option>
                                    <option value="high">High</option>
                                    <option value="medium">Medium</option>
                                    <option value="low">Low</option>
                                </select>

                                <select 
                                    value={filterStatus} 
                                    onChange={e => setFilterStatus(e.target.value)}
                                    className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                                >
                                    <option value="">All Statuses</option>
                                    <option value="new">New</option>
                                    <option value="investigating">Investigating</option>
                                    <option value="resolved">Resolved</option>
                                    <option value="false_positive">False Positive</option>
                                </select>

                                <button 
                                    onClick={exportCSV} 
                                    className="p-1.5 rounded-lg border border-border-primary/30 hover:bg-bg-hover hover:text-brand-teal text-text-secondary transition-colors cursor-pointer"
                                    title="Export filtered to CSV"
                                >
                                    <Download className="w-3.5 h-3.5" />
                                </button>

                                <button 
                                    onClick={fetchData} 
                                    className="p-1.5 rounded-lg border border-border-primary/30 hover:bg-bg-hover hover:text-brand-teal text-text-secondary transition-colors cursor-pointer"
                                    title="Refresh Threat List"
                                >
                                    <RefreshCw className="w-3.5 h-3.5" />
                                </button>

                                {/* List vs grouped selector */}
                                <div className="flex bg-bg-primary border border-border-primary/30 rounded-lg overflow-hidden shrink-0 h-7 select-none">
                                    <button
                                        onClick={() => setViewMode('list')}
                                        className={`px-2.5 py-0.5 text-xs font-bold transition-colors cursor-pointer ${viewMode === 'list' ? 'bg-brand-teal text-white' : 'text-text-tertiary hover:text-text-secondary'}`}
                                    >
                                        List
                                    </button>
                                    <button
                                        onClick={() => setViewMode('grouped')}
                                        className={`px-2.5 py-0.5 text-xs font-bold transition-colors cursor-pointer ${viewMode === 'grouped' ? 'bg-brand-teal text-white' : 'text-text-tertiary hover:text-text-secondary'}`}
                                    >
                                        Group
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    ) : (
                        <motion.div 
                            key="bulk"
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.12 }}
                            className="flex items-center justify-between w-full gap-3"
                        >
                            <div className="text-xs font-bold text-brand-sage uppercase tracking-wider flex items-center gap-1.5 pl-1.5">
                                <CheckCircle className="w-3.5 h-3.5 text-brand-sage" />
                                <span>{selectedAlerts.size} alerts selected for administrative updates</span>
                            </div>

                            <div className="flex flex-row items-center gap-2 shrink-0">
                                <select 
                                    value={bulkStatus} 
                                    onChange={e => setBulkStatus(e.target.value)}
                                    className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                                    disabled={bulkUpdating}
                                >
                                    <option value="">Apply bulk action state...</option>
                                    <option value="investigating">Mark Investigating</option>
                                    <option value="resolved">Mark Resolved</option>
                                    <option value="false_positive">Mark False Positive</option>
                                </select>

                                <button 
                                    onClick={handleBulkStatusUpdate}
                                    disabled={!bulkStatus || bulkUpdating}
                                    className="btn btn-sm btn-primary h-7 px-3 uppercase tracking-wider font-bold text-[10px] cursor-pointer"
                                >
                                    {bulkUpdating ? 'Processing...' : 'Apply Changes'}
                                </button>

                                <button 
                                    onClick={() => setSelectedAlerts(new Set())}
                                    disabled={bulkUpdating}
                                    className="px-3 py-1 text-xs border border-border-primary/50 text-text-secondary hover:text-text-primary bg-bg-secondary hover:bg-bg-tertiary transition-colors rounded-full font-bold cursor-pointer h-7"
                                >
                                    Clear
                                </button>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </motion.div>

            {/* Error messaging */}
            {error && (
                <motion.div variants={itemVariants} className="border border-status-critical/30 bg-status-critical-bg rounded-lg p-3 text-text-secondary text-xs flex items-center gap-2">
                    <CircleAlert className="w-3.5 h-3.5 text-status-critical shrink-0" />
                    <span>{error}</span>
                    <button onClick={() => setError('')} className="ml-auto text-text-tertiary hover:text-text-primary font-bold">✕</button>
                </motion.div>
            )}

            {/* Main alerts listing table */}
            <motion.div variants={itemVariants} className="card overflow-hidden border border-border-primary/45 shadow-sm">
                {loading ? (
                    <div className="p-16 flex items-center justify-center text-text-tertiary text-xs">
                        <RefreshCw className="w-4 h-4 animate-spin mr-3 text-brand-sage" /> Loading security incidents telemetry ledger...
                    </div>
                ) : filteredAlerts.length === 0 ? (
                    <div className="p-16 flex flex-col items-center justify-center text-center">
                        <ShieldAlert className="w-10 h-10 mb-3.5 opacity-25 text-brand-sage" />
                        <h4 className="text-sm font-bold text-text-secondary">No incidents matching filter settings</h4>
                        <p className="text-xs text-text-tertiary mt-0.5">Threat ledger is clear, or change your active search bounds.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                            <thead>
                                <tr className="bg-brand-teal text-white border-b border-border-primary/30 select-none">
                                    <th className="w-12 pl-6 py-3.5">
                                        <input
                                            type="checkbox"
                                            checked={selectedAlerts.size === filteredAlerts.length && filteredAlerts.length > 0}
                                            onChange={toggleSelectAll}
                                            className="w-3.5 h-3.5 rounded border-border-primary/50 text-brand-teal focus:ring-brand-teal cursor-pointer"
                                        />
                                    </th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Severity</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Alert Description</th>
                                    {viewMode === 'list' && <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Organization</th>}
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Sensor Host</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Status</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Trigger Time</th>
                                    <th className="pr-6 py-3.5 text-right text-xs font-bold uppercase tracking-wider text-white">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border-primary/20 text-xs bg-bg-secondary">
                                {viewMode === 'list' ? (
                                    filteredAlerts.map((alert) => {
                                        const isChecked = selectedAlerts.has(alert.id);
                                        const severity = alert.severity?.toLowerCase();
                                        const isNew = alert.currentState?.toLowerCase() === 'new';
                                        
                                        return (
                                            <tr 
                                                key={alert.id}
                                                onClick={() => handleRowClick(alert)}
                                                className="hover:bg-bg-tertiary/50 transition-all cursor-pointer group"
                                            >
                                                {/* Checkbox with left accent border */}
                                                <td 
                                                    className="pl-6 py-4" 
                                                    onClick={e => e.stopPropagation()}
                                                    style={{ borderLeft: `3px solid ${getSeverityColor(alert.severity)}` }}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={isChecked}
                                                        onChange={(e) => toggleAlertSelection(alert.id, e as any)}
                                                        className="w-3.5 h-3.5 rounded border-border-primary/50 text-brand-teal focus:ring-brand-teal cursor-pointer"
                                                    />
                                                </td>

                                                {/* Severity */}
                                                <td className="py-4">
                                                    <span className={`px-2 py-0.5 rounded text-[9px] font-bold border uppercase tracking-wider leading-none flex items-center gap-1 w-fit ${
                                                        severity === 'critical' ? 'bg-status-critical/10 text-status-critical border-status-critical/20' :
                                                        severity === 'high' || severity === 'medium' ? 'bg-status-warning/10 text-status-warning border-status-warning/20' :
                                                        'bg-status-success/10 text-status-success border-status-success/20'
                                                    }`}>
                                                        {alert.severity}
                                                    </span>
                                                </td>

                                                {/* Alert title and description */}
                                                <td className="py-4 max-w-sm">
                                                    <div className="flex items-center gap-2">
                                                        {isNew && (
                                                            <span className="relative flex h-1.5 w-1.5 shrink-0">
                                                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-sage opacity-75"></span>
                                                                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-brand-sage"></span>
                                                            </span>
                                                        )}
                                                        <span className="font-bold text-text-primary text-sm group-hover:text-brand-teal transition-colors truncate block">
                                                            {alert.title}
                                                        </span>
                                                    </div>
                                                    <span className="text-[10px] text-text-tertiary block mt-0.5 truncate max-w-xs md:max-w-md">
                                                        {cleanDescription(alert.description) || 'No description meta-notes loaded.'}
                                                    </span>
                                                </td>

                                                {/* Organization */}
                                                <td className="py-4 font-sans text-xs">
                                                    <span className="font-semibold text-text-primary">{alert.client?.name || 'Global'}</span>
                                                </td>

                                                {/* Sensor Host */}
                                                <td className="py-4">
                                                    <span className="font-mono text-[10px] text-text-secondary bg-bg-primary border border-border-primary/20 rounded px-1.5 py-0.5 select-all">
                                                        {alert.sensor?.hostname || 'Unknown Host'}
                                                    </span>
                                                </td>

                                                {/* Status state */}
                                                <td className="py-4 capitalize font-semibold text-text-secondary">
                                                    <span className={`px-2 py-0.5 rounded text-[9px] font-bold border uppercase tracking-wider leading-none ${
                                                        alert.currentState === 'new' ? 'bg-status-info/10 text-status-info border-status-info/20' :
                                                        alert.currentState === 'investigating' ? 'bg-status-warning/10 text-status-warning border-status-warning/20' :
                                                        alert.currentState === 'resolved' ? 'bg-status-success/10 text-status-success border-status-success/20' :
                                                        'bg-bg-tertiary text-text-secondary border-border-medium'
                                                    }`}>
                                                        {getStatusLabel(alert.currentState)}
                                                    </span>
                                                </td>

                                                {/* Time */}
                                                <td className="py-4 font-mono text-[10px] text-text-tertiary">
                                                    {new Date(alert.detectedAt).toLocaleString()}
                                                </td>

                                                {/* Actions */}
                                                <td className="pr-6 py-4 text-right" onClick={e => e.stopPropagation()}>
                                                    {actionLoadingId === alert.id ? (
                                                        <RefreshCw className="w-3.5 h-3.5 animate-spin inline-block text-brand-sage" />
                                                    ) : (
                                                        <div className="flex items-center justify-end gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                                            {isNew && (
                                                                <button
                                                                    onClick={() => handleUpdateAlert(alert.id, { currentState: 'investigating' })}
                                                                    className="p-1 text-text-secondary hover:text-brand-teal hover:bg-brand-teal/5 rounded-lg transition-colors cursor-pointer"
                                                                    title="Acknowledge & Investigate"
                                                                >
                                                                    <Check className="w-3.5 h-3.5" />
                                                                </button>
                                                            )}
                                                            {(alert.currentState === 'new' || alert.currentState === 'investigating') && (
                                                                <button
                                                                    onClick={() => handleUpdateAlert(alert.id, { currentState: 'resolved' })}
                                                                    className="p-1 text-status-success hover:bg-emerald-500/10 rounded-lg transition-colors cursor-pointer"
                                                                    title="Mark Resolved"
                                                                >
                                                                    <CheckCircle className="w-3.5 h-3.5" />
                                                                </button>
                                                            )}
                                                            <button
                                                                onClick={() => handleRowClick(alert)}
                                                                className="p-1 text-text-secondary hover:text-brand-teal hover:bg-brand-teal/5 rounded-lg transition-colors cursor-pointer"
                                                                title="View Incident Technical Specs"
                                                            >
                                                                <Eye className="w-3.5 h-3.5" />
                                                            </button>
                                                            <button
                                                                onClick={() => handleDeleteAlert(alert.id)}
                                                                className="p-1 text-text-tertiary hover:text-status-critical hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                                                                title="Purge Incident Row"
                                                            >
                                                                <Trash2 className="w-3.5 h-3.5" />
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })
                                ) : (
                                    Object.entries(groupedAlerts).map(([clientId, group]) => {
                                        const isExpanded = expandedClients.has(clientId);
                                        const allGroupSelected = group.alerts.length > 0 && group.alerts.every(a => selectedAlerts.has(a.id));
                                        
                                        return (
                                            <tbody key={clientId} className="border-b last:border-0 border-border-primary/20">
                                                {/* Group Header Row */}
                                                <tr 
                                                    onClick={() => toggleGroup(clientId)} 
                                                    className="cursor-pointer border-b border-border-primary/25 bg-bg-tertiary/25 hover:bg-bg-tertiary/50 transition-colors select-none"
                                                >
                                                    <td className="pl-6 py-3.5" onClick={e => e.stopPropagation()}>
                                                        <input
                                                            type="checkbox"
                                                            checked={allGroupSelected}
                                                            onChange={(e) => toggleGroupSelectAll(clientId, group.alerts, e as any)}
                                                            className="w-3.5 h-3.5 rounded border-border-primary/50 text-brand-teal focus:ring-brand-teal cursor-pointer"
                                                        />
                                                    </td>
                                                    <td colSpan={6} className="py-3">
                                                        <div className="flex items-center justify-between pr-4">
                                                            <div className="flex items-center gap-3">
                                                                <div className="p-1.5 rounded bg-bg-primary text-brand-teal border border-border-primary/20">
                                                                    <Building2 className="w-3.5 h-3.5" />
                                                                </div>
                                                                <div className="text-left">
                                                                    <h3 className="text-sm font-bold text-text-primary leading-none">{group.name}</h3>
                                                                    <span className="text-[10px] text-text-tertiary mt-1 block font-semibold">{group.alerts.length} threats logged</span>
                                                                </div>
                                                            </div>
                                                            <button className="text-text-tertiary hover:text-text-primary p-1 rounded transition-colors cursor-pointer">
                                                                {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                            </button>
                                                        </div>
                                                    </td>
                                                    <td></td>
                                                </tr>

                                                {/* Group Items */}
                                                {isExpanded && group.alerts.map((alert) => {
                                                    const isChecked = selectedAlerts.has(alert.id);
                                                    const severity = alert.severity?.toLowerCase();
                                                    const isNew = alert.currentState?.toLowerCase() === 'new';

                                                    return (
                                                        <tr
                                                            key={alert.id}
                                                            onClick={() => handleRowClick(alert)}
                                                            className="hover:bg-bg-tertiary/50 transition-all cursor-pointer group bg-bg-secondary/40"
                                                        >
                                                            {/* Checkbox with left accent border */}
                                                            <td 
                                                                className="pl-8 py-3.5" 
                                                                onClick={e => e.stopPropagation()}
                                                                style={{ borderLeft: `3px solid ${getSeverityColor(alert.severity)}` }}
                                                            >
                                                                <input
                                                                    type="checkbox"
                                                                    checked={isChecked}
                                                                    onChange={(e) => toggleAlertSelection(alert.id, e as any)}
                                                                    className="w-3.5 h-3.5 rounded border-border-primary/50 text-brand-teal focus:ring-brand-teal cursor-pointer"
                                                                />
                                                            </td>

                                                            {/* Severity */}
                                                            <td className="py-3.5">
                                                                <span className={`px-2 py-0.5 rounded text-[9px] font-bold border uppercase tracking-wider leading-none flex items-center gap-1 w-fit ${
                                                                    severity === 'critical' ? 'bg-status-critical/10 text-status-critical border-status-critical/20' :
                                                                    severity === 'high' || severity === 'medium' ? 'bg-status-warning/10 text-status-warning border-status-warning/20' :
                                                                    'bg-status-success/10 text-status-success border-status-success/20'
                                                                }`}>
                                                                    {alert.severity}
                                                                </span>
                                                            </td>

                                                            {/* Alert title and description */}
                                                            <td className="py-3.5 max-w-sm">
                                                                <div className="flex items-center gap-2">
                                                                    {isNew && (
                                                                        <span className="relative flex h-1.5 w-1.5 shrink-0">
                                                                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-sage opacity-75"></span>
                                                                            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-brand-sage"></span>
                                                                        </span>
                                                                    )}
                                                                    <span className="font-bold text-text-primary text-sm group-hover:text-brand-teal transition-colors truncate block">
                                                                        {alert.title}
                                                                    </span>
                                                                </div>
                                                                <span className="text-[10px] text-text-tertiary block mt-0.5 truncate max-w-xs md:max-w-md">
                                                                    {cleanDescription(alert.description) || 'No description meta-notes loaded.'}
                                                                </span>
                                                            </td>

                                                            {/* Sensor Host */}
                                                            <td className="py-3.5">
                                                                <span className="font-mono text-[10px] text-text-secondary bg-bg-primary border border-border-primary/20 rounded px-1.5 py-0.5 select-all">
                                                                    {alert.sensor?.hostname || 'Unknown Host'}
                                                                </span>
                                                            </td>

                                                            {/* Status state */}
                                                            <td className="py-3.5 capitalize font-semibold text-text-secondary">
                                                                <span className={`px-2 py-0.5 rounded text-[9px] font-bold border uppercase tracking-wider leading-none ${
                                                                    alert.currentState === 'new' ? 'bg-status-info/10 text-status-info border-status-info/20' :
                                                                    alert.currentState === 'investigating' ? 'bg-status-warning/10 text-status-warning border-status-warning/20' :
                                                                    alert.currentState === 'resolved' ? 'bg-status-success/10 text-status-success border-status-success/20' :
                                                                    'bg-bg-tertiary text-text-secondary border-border-medium'
                                                                }`}>
                                                                    {getStatusLabel(alert.currentState)}
                                                                </span>
                                                            </td>

                                                            {/* Time */}
                                                            <td className="py-3.5 font-mono text-[10px] text-text-tertiary">
                                                                {new Date(alert.detectedAt).toLocaleString()}
                                                            </td>

                                                            {/* Actions */}
                                                            <td className="pr-6 py-3.5 text-right" onClick={e => e.stopPropagation()}>
                                                                {actionLoadingId === alert.id ? (
                                                                    <RefreshCw className="w-3.5 h-3.5 animate-spin inline-block text-brand-sage" />
                                                                ) : (
                                                                    <div className="flex items-center justify-end gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                                                        {isNew && (
                                                                            <button
                                                                                onClick={() => handleUpdateAlert(alert.id, { currentState: 'investigating' })}
                                                                                className="p-1 text-text-secondary hover:text-brand-teal hover:bg-brand-teal/5 rounded-lg transition-colors cursor-pointer"
                                                                                title="Acknowledge & Investigate"
                                                                            >
                                                                                <Check className="w-3.5 h-3.5" />
                                                                            </button>
                                                                        )}
                                                                        {(alert.currentState === 'new' || alert.currentState === 'investigating') && (
                                                                            <button
                                                                                onClick={() => handleUpdateAlert(alert.id, { currentState: 'resolved' })}
                                                                                className="p-1 text-status-success hover:bg-emerald-500/10 rounded-lg transition-colors cursor-pointer"
                                                                                title="Mark Resolved"
                                                                            >
                                                                                <CheckCircle className="w-3.5 h-3.5" />
                                                                            </button>
                                                                        )}
                                                                        <button
                                                                            onClick={() => handleRowClick(alert)}
                                                                            className="p-1 text-text-secondary hover:text-brand-teal hover:bg-brand-teal/5 rounded-lg transition-colors cursor-pointer"
                                                                            title="View Incident Technical Specs"
                                                                        >
                                                                            <Eye className="w-3.5 h-3.5" />
                                                                        </button>
                                                                        <button
                                                                            onClick={() => handleDeleteAlert(alert.id)}
                                                                            className="p-1 text-text-tertiary hover:text-status-critical hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                                                                            title="Purge Incident Row"
                                                                        >
                                                                            <Trash2 className="w-3.5 h-3.5" />
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </motion.div>
        </motion.div>
    );
}
