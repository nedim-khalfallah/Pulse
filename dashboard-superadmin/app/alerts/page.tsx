'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Filter, Search, ChevronDown, ChevronRight, Activity, ShieldAlert, CheckCircle } from 'lucide-react';
import { alertsService, clientsService } from '@/lib/api-services';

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

    const toggleGroup = (clientId: string) => {
        const newExpanded = new Set(expandedClients);
        if (newExpanded.has(clientId)) {
            newExpanded.delete(clientId);
        } else {
            newExpanded.add(clientId);
        }
        setExpandedClients(newExpanded);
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

    const getSeverityColor = (severity: string) => {
        switch (severity.toLowerCase()) {
            case 'critical': return 'text-status-critical';
            case 'high': return 'text-status-warning';
            default: return 'text-text-secondary';
        }
    };

    const getSeverityBadge = (severity: string) => {
        const colors = {
            critical: 'bg-status-critical/10 text-status-critical border-status-critical/20',
            high: 'bg-status-warning/10 text-status-warning border-status-warning/20',
            medium: 'bg-status-warning/10 text-status-warning border-status-warning/20',
            low: 'bg-status-success/10 text-status-success border-status-success/20',
        };
        return colors[severity.toLowerCase() as keyof typeof colors] || colors.low;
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
                        <AlertTriangle className={`w-8 h-8 ${getSeverityColor(stat.alert_severity)}`} />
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

            {/* Alerts Content */}
            <div className="space-y-4">
                {viewMode === 'list' ? (
                    <div className="card overflow-hidden">
                        <table>
                            <thead>
                                <tr>
                                    <th>Severity</th>
                                    <th>Alert Details</th>
                                    <th>Organization</th>
                                    <th>Sensor</th>
                                    <th>Status</th>
                                    <th>Time</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredAlerts.length > 0 ? (
                                    filteredAlerts.map((alert) => (
                                        <tr key={alert.id}>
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
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan={6} className="text-center py-8 text-text-secondary">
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
                                    <div className={`p-2 rounded-lg ${group.alerts.some(a => a.severity === 'critical') ? 'bg-status-critical/10 text-status-critical' : 'bg-status-success/10 text-status-success'}`}>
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
                                                <tr key={alert.id}>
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
        </div>
    );
}
