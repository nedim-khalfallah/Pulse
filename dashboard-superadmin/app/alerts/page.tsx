'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Filter, Search, ChevronDown, ChevronRight, Activity, ShieldAlert, CheckCircle, Trash2, Download } from 'lucide-react';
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
}

export default function AlertsPage() {
    const [alerts, setAlerts] = useState<Alert[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [clients, setClients] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [viewMode, setViewMode] = useState<'list' | 'grouped'>('list');

    // Filters
    const [searchTerm, setSearchTerm] = useState('');
    const [filterClient, setFilterClient] = useState('');
    const [filterSeverity, setFilterSeverity] = useState('');

    // Expanded groups for grouped view
    const [expandedClients, setExpandedClients] = useState<Set<string>>(new Set());

    // Modal and selection state
    const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);
    const [showModal, setShowModal] = useState(false);
    const [selectedAlerts, setSelectedAlerts] = useState<Set<number>>(new Set());
    const [bulkStatus, setBulkStatus] = useState('');
    const [bulkUpdating, setBulkUpdating] = useState(false);

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [alertsData, statsData, clientsData] = await Promise.all([
                alertsService.getAll({ limit: 100 }), // Get last 100 alerts
                alertsService.getStats(),
                clientsService.getAll(),
            ]);
            setAlerts(alertsData.items || []);
            setStats(statsData);
            setClients(clientsData);
        } catch (error) {
            console.error('Failed to fetch alerts data:', error);
        } finally {
            setLoading(false);
        }
    };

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
        await alertsService.update(alertId, updates);
        fetchData();
    };

    const handleDeleteAlert = async (alertId: number) => {
        await alertsService.delete(alertId);
        fetchData();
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
        e.stopPropagation(); // Prevent row click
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
            await alertsService.bulkUpdate(
                Array.from(selectedAlerts),
                { currentState: bulkStatus }
            );
            setSelectedAlerts(new Set());
            setBulkStatus('');
            fetchData(); // Refresh
        } catch (error) {
            console.error('Failed to bulk update alerts:', error);
            alert('Failed to update alerts');
        } finally {
            setBulkUpdating(false);
        }
    };

    const filteredAlerts = alerts.filter(alert => {
        const matchesSearch = alert.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
            alert.description?.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesClient = !filterClient || alert.client?.id === filterClient;
        const matchesSeverity = !filterSeverity || alert.severity === filterSeverity;
        return matchesSearch && matchesClient && matchesSeverity;
    });

    // Group alerts by client
    const groupedAlerts = filteredAlerts.reduce((acc, alert) => {
        const clientId = alert.client?.id || 'unknown';
        const clientName = alert.client?.name || 'Unknown Client';
        if (!acc[clientId]) {
            acc[clientId] = { name: clientName, alerts: [] };
        }
        acc[clientId].alerts.push(alert);
        return acc;
    }, {} as Record<string, { name: string, alerts: Alert[] }>);

    const getSeverityBadge = (severity: string) => {
        const s = severity?.toLowerCase();
        if (s === 'critical') return 'bg-status-critical/10 text-status-critical border-status-critical/20';
        if (s === 'high') return 'bg-status-warning/10 text-status-warning border-status-warning/20';
        if (s === 'medium') return 'bg-status-warning/10 text-status-warning border-status-warning/20';
        if (s === 'low') return 'bg-status-success/10 text-status-success border-status-success/20';
        return 'bg-bg-tertiary text-text-secondary border-border-medium';
    };

    return (
        <div className="space-y-6 animate-fade-in relative">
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

            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
                        System Alerts
                        {!loading && stats?.bySeverity && (
                            <div className="flex items-center gap-2">
                                {stats.bySeverity.map((stat: any) => {
                                    const s = stat.alert_severity.toLowerCase();
                                    const badgeClass = 
                                        s === 'critical' ? 'text-status-critical bg-status-critical/10 border-status-critical/20' :
                                        s === 'high' ? 'text-status-warning bg-status-warning/10 border-status-warning/20' :
                                        'text-text-secondary bg-bg-tertiary border-border-medium';
                                    
                                    return stat.count > 0 ? (
                                        <span key={stat.alert_severity} className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1 uppercase tracking-wider ${badgeClass}`}>
                                            <AlertTriangle className="w-3 h-3" /> {stat.count} {stat.alert_severity}
                                        </span>
                                    ) : null;
                                })}
                            </div>
                        )}
                    </h1>
                    <p className="text-text-tertiary text-sm mt-1">Cross-client threat monitoring and incident response.</p>
                </div>
                <div className="flex space-x-2">
                    <button
                        onClick={exportCSV}
                        className="btn btn-secondary flex items-center gap-2 text-sm h-9"
                        title="Export to CSV"
                    >
                        <Download className="w-3.5 h-3.5" /> Export CSV
                    </button>
                    <div className="flex bg-bg-secondary border border-border-medium rounded-[var(--radius-md)] overflow-hidden">
                        <button
                            onClick={() => setViewMode('list')}
                            className={`px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer ${viewMode === 'list' ? 'bg-bg-tertiary text-text-primary' : 'text-text-tertiary hover:text-text-secondary'}`}
                        >
                            List View
                        </button>
                        <button
                            onClick={() => setViewMode('grouped')}
                            className={`px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer ${viewMode === 'grouped' ? 'bg-bg-tertiary text-text-primary' : 'text-text-tertiary hover:text-text-secondary'}`}
                        >
                            Grouped
                        </button>
                    </div>
                </div>
            </div>

            {/* Filters */}
            <div className="card p-3 shadow-sm border border-border-subtle">
                <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
                    <div className="relative md:col-span-4 search-input">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                        <input
                            type="text"
                            placeholder="Search alerts by title or description..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-10 h-10 bg-bg-primary border-border-subtle hover:border-border-medium focus:border-brand-teal transition-colors"
                        />
                    </div>
                    <select
                        value={filterClient}
                        onChange={(e) => setFilterClient(e.target.value)}
                        className="w-full md:col-span-1 h-10 bg-bg-primary border-border-subtle hover:border-border-medium focus:border-brand-teal transition-colors text-sm"
                    >
                        <option value="">All Organizations</option>
                        {clients.map(client => (
                            <option key={client.id} value={client.id}>{client.name}</option>
                        ))}
                    </select>
                    <select
                        value={filterSeverity}
                        onChange={(e) => setFilterSeverity(e.target.value)}
                        className="w-full md:col-span-1 h-10 bg-bg-primary border-border-subtle hover:border-border-medium focus:border-brand-teal transition-colors text-sm"
                    >
                        <option value="">All Severities</option>
                        <option value="critical">Critical</option>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                    </select>
                </div>
            </div>

            {/* Bulk Actions Bar */}
            {selectedAlerts.size > 0 && (
                <div className="card p-3 border-status-success/30 bg-status-success/5 flex items-center justify-between animate-fade-in shadow-sm">
                    <p className="text-status-success font-bold text-sm flex items-center gap-2">
                        <CheckCircle className="w-4 h-4" />
                        {selectedAlerts.size} alert(s) selected
                    </p>
                    <div className="flex items-center gap-3">
                        <select
                            value={bulkStatus}
                            onChange={(e) => setBulkStatus(e.target.value)}
                            className="h-9 min-w-[180px] bg-bg-primary text-sm font-medium"
                            disabled={bulkUpdating}
                        >
                            <option value="">Select Bulk Action...</option>
                            <option value="investigating">Mark as Investigating</option>
                            <option value="resolved">Mark as Resolved</option>
                            <option value="false_positive">Mark as False Positive</option>
                        </select>
                        <button
                            onClick={handleBulkStatusUpdate}
                            disabled={!bulkStatus || bulkUpdating}
                            className="btn btn-primary h-9"
                        >
                            {bulkUpdating ? 'Updating...' : 'Apply'}
                        </button>
                        <button
                            onClick={() => setSelectedAlerts(new Set())}
                            className="btn btn-secondary h-9"
                        >
                            Clear
                        </button>
                    </div>
                </div>
            )}

            {/* Alerts Content */}
            <div className="card overflow-hidden shadow-sm">
                {loading ? (
                    <div className="flex items-center justify-center py-24 text-text-tertiary text-sm">
                        Loading alerts...
                    </div>
                ) : filteredAlerts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 text-text-tertiary">
                        <ShieldAlert className="w-12 h-12 mb-4 opacity-20" />
                        <p className="text-base font-medium text-text-secondary">No alerts found</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr>
                                    <th className="w-12 pl-4">
                                        <input
                                            type="checkbox"
                                            checked={selectedAlerts.size === filteredAlerts.length && filteredAlerts.length > 0}
                                            onChange={toggleSelectAll}
                                            className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary cursor-pointer transition-colors"
                                        />
                                    </th>
                                    <th>Severity</th>
                                    <th>Alert Details</th>
                                    {viewMode === 'list' && <th>Organization</th>}
                                    <th>Sensor</th>
                                    <th>Status</th>
                                    <th>Time</th>
                                    <th></th>
                                </tr>
                            </thead>
                            {viewMode === 'list' ? (
                                <tbody>
                                    {filteredAlerts.map((alert) => (
                                        <tr
                                            key={alert.id}
                                            onClick={() => handleRowClick(alert)}
                                            className="hover:bg-bg-tertiary/50 cursor-pointer transition-colors group"
                                        >
                                            <td className="pl-4" onClick={(e) => e.stopPropagation()}>
                                                <input
                                                    type="checkbox"
                                                    checked={selectedAlerts.has(alert.id)}
                                                    onChange={(e) => toggleAlertSelection(alert.id, e as any)}
                                                    className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary cursor-pointer transition-colors"
                                                />
                                            </td>
                                            <td>
                                                <span className={`px-2 py-0.5 inline-flex text-xs font-semibold rounded-full border ${getSeverityBadge(alert.severity)}`}>
                                                    {alert.severity}
                                                </span>
                                            </td>
                                            <td>
                                                <div>
                                                    <div className="text-sm font-medium text-text-primary group-hover:text-brand-teal transition-colors">{alert.title}</div>
                                                    <div className="text-xs text-text-tertiary truncate max-w-[200px] xl:max-w-md">{alert.description}</div>
                                                </div>
                                            </td>
                                            <td className="text-sm text-text-secondary">{alert.client?.name}</td>
                                            <td className="text-sm text-text-secondary font-mono text-[11px]">{alert.sensor?.hostname}</td>
                                            <td>
                                                <span className="text-[11px] font-medium text-text-secondary bg-bg-tertiary border border-border-medium px-2 py-1 rounded capitalize tracking-wide">
                                                    {alert.currentState.replace('_', ' ')}
                                                </span>
                                            </td>
                                            <td className="text-xs text-text-secondary font-mono">
                                                {new Date(alert.detectedAt).toLocaleString()}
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
                                    ))}
                                </tbody>
                            ) : (
                                Object.entries(groupedAlerts).map(([clientId, group]) => {
                                    const isExpanded = expandedClients.has(clientId);
                                    const allGroupSelected = group.alerts.length > 0 && group.alerts.every(a => selectedAlerts.has(a.id));
                                    
                                    return (
                                        <tbody key={clientId} className="border-b last:border-0 border-border-subtle">
                                            <tr 
                                                onClick={(e) => toggleGroup(clientId, e)} 
                                                className="cursor-pointer border-b border-border-subtle hover:bg-bg-tertiary/30 transition-colors"
                                            >
                                                <td className="pl-4" onClick={(e) => e.stopPropagation()}>
                                                    <input
                                                        type="checkbox"
                                                        checked={allGroupSelected}
                                                        onChange={(e) => toggleGroupSelectAll(clientId, group.alerts, e as any)}
                                                        className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary cursor-pointer transition-colors"
                                                    />
                                                </td>
                                                <td colSpan={6} className="py-3">
                                                    <div className="flex items-center justify-between pr-4">
                                                        <div className="flex items-center gap-3">
                                                            <div className="p-1.5 rounded-[var(--radius-sm)] bg-bg-tertiary text-text-secondary border border-border-medium">
                                                                <ShieldAlert className="w-4 h-4" />
                                                            </div>
                                                            <div className="text-left">
                                                                <h3 className="text-sm font-bold text-text-primary">{group.name}</h3>
                                                                <p className="text-xs text-text-tertiary mt-0.5">{group.alerts.length} Active Alerts</p>
                                                            </div>
                                                        </div>
                                                        <button className="text-text-tertiary hover:text-text-primary p-1 rounded transition-colors">
                                                            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                            {isExpanded && group.alerts.map((alert) => (
                                                <tr
                                                    key={alert.id}
                                                    onClick={() => handleRowClick(alert)}
                                                    className="hover:bg-bg-tertiary/50 cursor-pointer transition-colors group bg-bg-secondary/30"
                                                >
                                                    <td className="pl-4" onClick={(e) => e.stopPropagation()}>
                                                        <input
                                                            type="checkbox"
                                                            checked={selectedAlerts.has(alert.id)}
                                                            onChange={(e) => toggleAlertSelection(alert.id, e as any)}
                                                            className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary cursor-pointer transition-colors"
                                                        />
                                                    </td>
                                                    <td>
                                                        <span className={`px-2 py-0.5 inline-flex text-xs font-semibold rounded-full border ${getSeverityBadge(alert.severity)}`}>
                                                            {alert.severity}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <div>
                                                            <div className="text-sm font-medium text-text-primary group-hover:text-brand-teal transition-colors">{alert.title}</div>
                                                            <div className="text-xs text-text-tertiary truncate max-w-[200px] xl:max-w-md">{alert.description}</div>
                                                        </div>
                                                    </td>
                                                    <td className="text-sm text-text-secondary font-mono text-[11px]">{alert.sensor?.hostname}</td>
                                                    <td>
                                                        <span className="text-[11px] font-medium text-text-secondary bg-bg-tertiary border border-border-medium px-2 py-1 rounded capitalize tracking-wide">
                                                            {alert.currentState.replace('_', ' ')}
                                                        </span>
                                                    </td>
                                                    <td className="text-xs text-text-secondary font-mono">
                                                        {new Date(alert.detectedAt).toLocaleString()}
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
                                            ))}
                                        </tbody>
                                    );
                                })
                            )}
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
