'use client';

import { useEffect, useState } from 'react';
import { FileText, Filter, Search, ChevronDown, ChevronRight, Activity, Terminal } from 'lucide-react';
import { logsService, clientsService } from '@/lib/api-services';

interface Log {
    id: number;
    eventType: string;
    timestamp: string;
    payload: any;
    sensor: { id: string; hostname: string };
    client: { id: string; name: string };
}

// Classify log event types
const AUDIT_EVENT_TYPES = ['login', 'logout', 'user_created', 'user_updated', 'user_deleted', 'config_changed', 'api_key_generated', 'client_created', 'client_updated', 'password_changed'];

function isAuditEvent(eventType: string): boolean {
    return AUDIT_EVENT_TYPES.some(t => eventType.toLowerCase().includes(t));
}

export default function LogsPage() {
    const [logs, setLogs] = useState<Log[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [clients, setClients] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [viewMode, setViewMode] = useState<'list' | 'grouped'>('list');
    const [activeTab, setActiveTab] = useState<'all' | 'system' | 'audit'>('all');



    // Filters
    const [searchTerm, setSearchTerm] = useState('');
    const [filterClient, setFilterClient] = useState('');
    const [filterType, setFilterType] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');

    // Expanded groups for grouped view
    const [expandedClients, setExpandedClients] = useState<Set<string>>(new Set());

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [logsData, statsData, clientsData] = await Promise.all([
                logsService.getAll({ limit: 100, startDate: startDate || undefined, endDate: endDate || undefined }), // Get last 100 logs
                logsService.getStats(),
                clientsService.getAll(),
            ]);
            setLogs(logsData.items || []);
            setStats(statsData);
            setClients(clientsData);
        } catch (error) {
            console.error('Failed to fetch logs data:', error);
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

    const filteredLogs = logs.filter(log => {
        const matchesSearch = log.eventType.toLowerCase().includes(searchTerm.toLowerCase()) ||
            JSON.stringify(log.payload).toLowerCase().includes(searchTerm.toLowerCase());
        const matchesClient = !filterClient || log.client?.id === filterClient;
        const matchesType = !filterType || log.eventType === filterType;
        const matchesTab = activeTab === 'all' ||
            (activeTab === 'audit' && isAuditEvent(log.eventType)) ||
            (activeTab === 'system' && !isAuditEvent(log.eventType));
        return matchesSearch && matchesClient && matchesType && matchesTab;
    });

    // Group logs by client
    const groupedLogs = filteredLogs.reduce((acc, log) => {
        const clientId = log.client?.id || 'unknown';
        const clientName = log.client?.name || 'Unknown Client';
        if (!acc[clientId]) {
            acc[clientId] = { name: clientName, logs: [] };
        }
        acc[clientId].logs.push(log);
        return acc;
    }, {} as Record<string, { name: string, logs: Log[] }>);

    // Dynamic event types for filter
    const eventTypes = Array.from(new Set(logs.map(l => l.eventType)));

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full">
                <div className="text-lg text-text-secondary animate-pulse">Loading system logs...</div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-text-primary">System Telemetry</h1>
                    <p className="text-text-secondary mt-1">Raw telemetry and event logs</p>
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

            {/* Log Type Tabs */}
            <div className="flex gap-0 border-b border-border-medium">
                {(['all', 'system', 'audit'] as const).map(tab => (
                    <button
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${activeTab === tab
                                ? 'border-text-primary text-text-primary'
                                : 'border-transparent text-text-secondary hover:text-text-primary'
                            }`}
                    >
                        {tab === 'all' ? 'All Logs' : tab === 'system' ? 'System Logs' : 'Audit Logs'}
                    </button>
                ))}
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {stats?.byType?.slice(0, 4).map((stat: any) => (
                    <div key={stat.eventType} className="card p-4 flex items-center justify-between">
                        <div>
                            <p className="text-text-secondary text-sm uppercase font-semibold truncate max-w-[120px]" title={stat.eventType}>{stat.eventType}</p>
                            <p className="text-2xl font-bold text-text-primary mt-1">{stat.count}</p>
                        </div>
                        <Activity className="w-8 h-8 text-secondary" />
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
                            placeholder="Search logs..."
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
                            value={filterType}
                            onChange={(e) => setFilterType(e.target.value)}
                            className="w-full"
                        >
                            <option value="">All Event Types</option>
                            {eventTypes.map(type => (
                                <option key={type} value={type}>{type}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-xs text-text-tertiary mb-1">From</label>
                        <input
                            type="date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            className="w-full"
                        />
                    </div>
                    <div>
                        <label className="block text-xs text-text-tertiary mb-1">To</label>
                        <input
                            type="date"
                            value={endDate}
                            onChange={(e) => setEndDate(e.target.value)}
                            className="w-full"
                        />
                    </div>
                    <div className="flex items-end gap-2">
                        <button
                            onClick={fetchData}
                            className="btn btn-primary w-full"
                        >
                            Apply
                        </button>
                        {(startDate || endDate) && (
                            <button
                                onClick={() => { setStartDate(''); setEndDate(''); }}
                                className="btn btn-secondary whitespace-nowrap"
                                title="Clear dates"
                            >
                                ✕
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Logs Content */}
            <div className="space-y-4">
                {viewMode === 'list' ? (
                    <div className="card overflow-hidden">
                        <table>
                            <thead>
                                <tr>
                                    <th>Event Type</th>
                                    <th>Payload Preview</th>
                                    <th>Organization</th>
                                    <th>Sensor</th>
                                    <th>Time</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredLogs.length > 0 ? (
                                    filteredLogs.map((log) => (
                                        <tr key={log.id}>
                                            <td>
                                                <span className="text-xs font-mono text-text-secondary bg-bg-tertiary px-2 py-1 rounded border border-border-medium">
                                                    {log.eventType}
                                                </span>
                                            </td>
                                            <td>
                                                <div className="text-xs font-mono text-text-tertiary truncate max-w-sm">
                                                    {JSON.stringify(log.payload)}
                                                </div>
                                            </td>
                                            <td className="text-sm text-text-secondary">{log.client?.name}</td>
                                            <td className="text-sm text-text-secondary font-mono text-xs">{log.sensor?.hostname}</td>
                                            <td className="text-xs text-text-secondary">
                                                {new Date(log.timestamp).toLocaleString()}
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan={5} className="text-center py-8 text-text-secondary">
                                            No logs found matching your criteria.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    Object.entries(groupedLogs).map(([clientId, group]) => (
                        <div key={clientId} className="card overflow-hidden">
                            <button
                                onClick={() => toggleGroup(clientId)}
                                className="w-full px-6 py-4 flex items-center justify-between hover:bg-bg-tertiary/50 transition-colors"
                            >
                                <div className="flex items-center space-x-4">
                                    <div className="p-2 rounded-lg bg-bg-tertiary text-text-secondary">
                                        <Terminal className="w-5 h-5" />
                                    </div>
                                    <div className="text-left">
                                        <h3 className="text-lg font-bold text-text-primary">{group.name}</h3>
                                        <p className="text-sm text-text-secondary">{group.logs.length} Log Entries</p>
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
                                                <th>Event Type</th>
                                                <th>Payload Preview</th>
                                                <th>Sensor</th>
                                                <th>Time</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {group.logs.map((log) => (
                                                <tr key={log.id}>
                                                    <td className="w-32">
                                                        <span className="text-xs font-mono text-text-secondary bg-bg-tertiary px-2 py-1 rounded border border-border-medium">
                                                            {log.eventType}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <div className="text-xs font-mono text-text-tertiary truncate max-w-md">
                                                            {JSON.stringify(log.payload)}
                                                        </div>
                                                    </td>
                                                    <td className="text-sm text-text-secondary font-mono text-xs">{log.sensor?.hostname}</td>
                                                    <td className="text-xs text-text-secondary">
                                                        {new Date(log.timestamp).toLocaleString()}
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
