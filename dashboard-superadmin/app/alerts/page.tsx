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
        // Refresh data
        fetchData();
    };

    const handleDeleteAlert = async (alertId: number, e: React.MouseEvent) => {
        e.stopPropagation();
        if (!confirm('Delete this alert? This cannot be undone.')) return;
        try {
            await alertsService.delete(alertId);
            fetchData();
        } catch (error) {
            console.error('Failed to delete alert:', error);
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
        if (selectedAlerts.size === filteredAlerts.length) {
            setSelectedAlerts(new Set());
        } else {
            setSelectedAlerts(new Set(filteredAlerts.map(a => a.id)));
        }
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
        const s = severity.toLowerCase();
        if (s === 'critical') return 'bg-bg-elevated text-text-primary border-border-strong font-bold';
        if (s === 'high') return 'bg-bg-tertiary text-text-primary border-border-medium';
        return 'bg-bg-secondary text-text-secondary border-border-subtle';
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full">
                <div className="text-lg text-text-secondary animate-pulse">Loading alerts...</div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-text-primary">System Alerts</h1>
                    <p className="text-text-secondary mt-1">Cross-client threat monitoring</p>
                </div>
                <div className="flex space-x-2">
                    <button
                        onClick={exportCSV}
                        className="btn btn-secondary flex items-center gap-2"
                        title="Export to CSV"
                    >
                        <Download className="w-4 h-4" /> Export CSV
                    </button>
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
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {stats?.bySeverity?.map((stat: any) => (
                    <div key={stat.alert_severity} className="card p-4 flex items-center justify-between">
                        <div>
                            <p className="text-text-secondary text-sm uppercase font-semibold">{stat.alert_severity}</p>
                            <p className="text-2xl font-bold text-text-primary mt-1">{stat.count}</p>
                        </div>
                        <AlertTriangle className="w-8 h-8 text-text-secondary" />
                    </div>
                ))}
            </div>

            {/* Filters */}
            <div className="card p-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-tertiary w-4 h-4" />
                        <input
                            type="text"
                            placeholder="Search alerts..."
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
                    <div className="relative">
                        <select
                            value={filterSeverity}
                            onChange={(e) => setFilterSeverity(e.target.value)}
                            className="w-full"
                        >
                            <option value="">All Severities</option>
                            <option value="critical">Critical</option>
                            <option value="high">High</option>
                            <option value="medium">Medium</option>
                            <option value="low">Low</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* Bulk Actions Bar */}
            {selectedAlerts.size > 0 && (
                <div className="card p-4 border-border-strong">
                    <div className="flex items-center justify-between">
                        <p className="text-white font-medium">{selectedAlerts.size} alert(s) selected</p>
                        <div className="flex items-center gap-3">
                            <select
                                value={bulkStatus}
                                onChange={(e) => setBulkStatus(e.target.value)}
                                className="input"
                                disabled={bulkUpdating}
                            >
                                <option value="">Bulk Action...</option>
                                <option value="investigating">Mark as Investigating</option>
                                <option value="resolved">Mark as Resolved</option>
                                <option value="false_positive">Mark as False Positive</option>
                            </select>
                            <button
                                onClick={handleBulkStatusUpdate}
                                disabled={!bulkStatus || bulkUpdating}
                                className="btn btn-primary"
                            >
                                {bulkUpdating ? 'Updating...' : 'Apply'}
                            </button>
                            <button
                                onClick={() => setSelectedAlerts(new Set())}
                                className="btn btn-secondary"
                            >
                                Clear Selection
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Alerts Content */}
            <div className="space-y-4">
                {viewMode === 'list' ? (
                    <div className="card overflow-hidden">
                        <table>
                            <thead>
                                <tr>
                                    <th className="w-12">
                                        <input
                                            type="checkbox"
                                            checked={selectedAlerts.size === filteredAlerts.length && filteredAlerts.length > 0}
                                            onChange={toggleSelectAll}
                                            className="rounded bg-gray-800 border-gray-700"
                                        />
                                    </th>
                                    <th>Severity</th>
                                    <th>Alert Details</th>
                                    <th>Organization</th>
                                    <th>Sensor</th>
                                    <th>Status</th>
                                    <th>Time</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredAlerts.length > 0 ? (
                                    filteredAlerts.map((alert) => (
                                        <tr
                                            key={alert.id}
                                            onClick={() => handleRowClick(alert)}
                                            className="hover:bg-bg-tertiary/50 cursor-pointer transition-colors"
                                        >
                                            <td onClick={(e) => e.stopPropagation()}>
                                                <input
                                                    type="checkbox"
                                                    checked={selectedAlerts.has(alert.id)}
                                                    onChange={(e) => toggleAlertSelection(alert.id, e as any)}
                                                    className="rounded bg-gray-800 border-gray-700"
                                                />
                                            </td>
                                            <td>
                                                <span className={`px-2 py-0.5 inline-flex text-xs font-semibold rounded-full border ${getSeverityBadge(alert.severity)}`}>
                                                    {alert.severity}
                                                </span>
                                            </td>
                                            <td>
                                                <div>
                                                    <div className="text-sm font-medium text-text-primary">{alert.title}</div>
                                                    <div className="text-xs text-text-tertiary truncate max-w-xs">{alert.description}</div>
                                                </div>
                                            </td>
                                            <td className="text-sm text-text-secondary">{alert.client?.name}</td>
                                            <td className="text-sm text-text-secondary font-mono text-xs">{alert.sensor?.hostname}</td>
                                            <td>
                                                <span className="text-xs font-medium text-text-secondary bg-bg-tertiary px-2 py-1 rounded">
                                                    {alert.currentState}
                                                </span>
                                            </td>
                                            <td className="text-xs text-text-secondary">
                                                {new Date(alert.detectedAt).toLocaleString()}
                                            </td>
                                            <td onClick={(e) => e.stopPropagation()}>
                                                <button
                                                    onClick={(e) => handleDeleteAlert(alert.id, e)}
                                                    className="p-1.5 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                                                    title="Delete alert"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan={7} className="text-center py-8 text-text-secondary">
                                            No alerts found matching your criteria.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    Object.entries(groupedAlerts).map(([clientId, group]) => (
                        <div key={clientId} className="card overflow-hidden">
                            <button
                                onClick={() => toggleGroup(clientId)}
                                className="w-full px-6 py-4 flex items-center justify-between hover:bg-bg-tertiary/50 transition-colors"
                            >
                                <div className="flex items-center space-x-4">
                                    <div className="p-2 rounded-[var(--radius-sm)] bg-bg-tertiary text-text-secondary">
                                        <ShieldAlert className="w-5 h-5" />
                                    </div>
                                    <div className="text-left">
                                        <h3 className="text-lg font-bold text-text-primary">{group.name}</h3>
                                        <p className="text-sm text-text-secondary">{group.alerts.length} Active Alerts</p>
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
                                                <th>Severity</th>
                                                <th>Alert Details</th>
                                                <th>Sensor</th>
                                                <th>Time</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {group.alerts.map((alert) => (
                                                <tr
                                                    key={alert.id}
                                                    onClick={() => handleRowClick(alert)}
                                                    className="hover:bg-bg-tertiary/50 cursor-pointer transition-colors"
                                                >
                                                    <td className="w-24">
                                                        <span className={`px-2 py-0.5 inline-flex text-xs font-semibold rounded-full border ${getSeverityBadge(alert.severity)}`}>
                                                            {alert.severity}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <div>
                                                            <div className="text-sm font-medium text-text-primary">{alert.title}</div>
                                                            <div className="text-xs text-text-tertiary">{alert.description}</div>
                                                        </div>
                                                    </td>
                                                    <td className="text-sm text-text-secondary font-mono text-xs">{alert.sensor?.hostname}</td>
                                                    <td className="text-xs text-text-secondary">
                                                        {new Date(alert.detectedAt).toLocaleString()}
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

            {/* Alert Details Modal */}
            <AlertDetailsModal
                alert={selectedAlert}
                isOpen={showModal}
                onClose={() => {
                    setShowModal(false);
                    setSelectedAlert(null);
                }}
                onUpdate={handleUpdateAlert}
            />
        </div>
    );
}
