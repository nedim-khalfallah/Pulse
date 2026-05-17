'use client';

import { useEffect, useState } from 'react';
import { FileText, Filter, Search, ChevronDown, ChevronRight, Activity, Terminal } from 'lucide-react';
import { logsService, clientsService } from '@/lib/api-services';
import { LogDetailsModal } from '@/components/LogDetailsModal';

interface Log {
    id: number;
    eventType: string;
    timestamp: string;
    payload: any;
    sensor: { id: string; hostname: string };
    client: { id: string; name: string };
}

// Classify log event types
const AUDIT_EVENT_TYPES = ['login', 'logout', 'user_created', 'user_updated', 'user_deleted', 'config_changed', 'client_created', 'client_updated', 'password_changed'];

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

    // Modal State
    const [selectedLog, setSelectedLog] = useState<Log | null>(null);
    const [showModal, setShowModal] = useState(false);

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
                logsService.getAll({ limit: 100, startDate: startDate || undefined, endDate: endDate || undefined }),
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

    const handleRowClick = (log: Log) => {
        setSelectedLog(log);
        setShowModal(true);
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

    return (
        <div className="space-y-6 animate-fade-in relative">
            <LogDetailsModal
                log={selectedLog}
                isOpen={showModal}
                onClose={() => {
                    setShowModal(false);
                    setSelectedLog(null);
                }}
            />

            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary flex flex-wrap items-center gap-3">
                        System Telemetry
                        {!loading && stats?.byType && (
                            <div className="flex flex-wrap items-center gap-2">
                                {stats.byType.slice(0, 3).map((stat: any) => (
                                    <span key={stat.eventType} className="text-xs font-semibold text-brand-navy bg-brand-navy/10 border border-brand-navy/20 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                        <Activity className="w-3.5 h-3.5" /> {stat.count} {stat.eventType}
                                    </span>
                                ))}
                            </div>
                        )}
                    </h1>
                    <p className="text-text-tertiary text-sm mt-2">Raw telemetry and event logs across all components.</p>
                </div>
                <div className="flex space-x-2">
                    <div className="flex bg-bg-secondary border border-border-medium rounded-md overflow-hidden">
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

            {/* Log Type Tabs */}
            <div className="flex gap-6 border-b border-border-subtle">
                {(['all', 'system', 'audit'] as const).map(tab => (
                    <button
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        className={`flex items-center gap-2 pb-3 px-1 text-sm font-medium border-b-2 transition-colors cursor-pointer ${activeTab === tab
                                ? 'border-text-primary text-text-primary'
                                : 'border-transparent text-text-tertiary hover:text-text-secondary'
                            }`}
                    >
                        {tab === 'all' ? 'All Logs' : tab === 'system' ? 'System Logs' : 'Audit Logs'}
                    </button>
                ))}
            </div>

            {/* Filters */}
            <div className="card p-4">
                <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
                    <div className="relative search-input md:col-span-2">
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
                        <input
                            type="date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            className="w-full"
                            title="From Date"
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <input
                            type="date"
                            value={endDate}
                            onChange={(e) => setEndDate(e.target.value)}
                            className="w-full"
                            title="To Date"
                        />
                        <button
                            onClick={fetchData}
                            className="btn btn-primary px-3 h-10 shrink-0"
                            title="Apply Filters"
                        >
                            <Filter className="w-4 h-4" />
                        </button>
                        {(startDate || endDate) && (
                            <button
                                onClick={() => { setStartDate(''); setEndDate(''); fetchData(); }}
                                className="btn btn-secondary px-3 h-10 shrink-0"
                                title="Clear dates"
                            >
                                ✕
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Logs Content */}
            <div className="card overflow-hidden">
                {loading ? (
                    <div className="flex items-center justify-center py-24 text-text-tertiary text-sm">
                        Loading system logs...
                    </div>
                ) : filteredLogs.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 text-text-tertiary">
                        <FileText className="w-12 h-12 mb-4 opacity-20" />
                        <p className="text-base font-medium text-text-secondary">No logs found matching criteria</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr>
                                    <th>Event Type</th>
                                    <th>Payload Preview</th>
                                    {viewMode === 'list' && <th>Organization</th>}
                                    <th>Sensor</th>
                                    <th>Time</th>
                                    <th></th>
                                </tr>
                            </thead>
                            {viewMode === 'list' ? (
                                <tbody>
                                    {filteredLogs.map((log) => (
                                        <tr 
                                            key={log.id}
                                            onClick={() => handleRowClick(log)}
                                            className="hover:bg-bg-tertiary/50 cursor-pointer transition-colors group"
                                        >
                                            <td>
                                                <span className="text-[11px] font-mono font-semibold text-text-secondary bg-bg-tertiary px-2 py-1 rounded border border-border-medium tracking-wide">
                                                    {log.eventType}
                                                </span>
                                            </td>
                                            <td>
                                                <div className="text-[11px] font-mono text-text-tertiary truncate max-w-xs xl:max-w-md bg-bg-primary border border-border-subtle px-2 py-1 rounded">
                                                    {JSON.stringify(log.payload)}
                                                </div>
                                            </td>
                                            <td className="text-sm text-text-secondary">{log.client?.name || 'System'}</td>
                                            <td className="text-sm text-text-secondary font-mono text-[11px]">{log.sensor?.hostname || 'N/A'}</td>
                                            <td className="text-xs text-text-secondary font-mono">
                                                {new Date(log.timestamp).toLocaleString()}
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
                                Object.entries(groupedLogs).map(([clientId, group]) => {
                                    const isExpanded = expandedClients.has(clientId);
                                    
                                    return (
                                        <tbody key={clientId} className="border-b last:border-0 border-border-subtle">
                                            <tr 
                                                onClick={(e) => toggleGroup(clientId, e)} 
                                                className="cursor-pointer border-b border-border-subtle hover:bg-bg-tertiary/30 transition-colors"
                                            >
                                                <td colSpan={6} className="py-3">
                                                    <div className="flex items-center justify-between pr-4">
                                                        <div className="flex items-center gap-3">
                                                            <div className="p-1.5 rounded-[var(--radius-sm)] bg-bg-tertiary text-text-secondary border border-border-medium">
                                                                <Terminal className="w-4 h-4" />
                                                            </div>
                                                            <div className="text-left">
                                                                <h3 className="text-sm font-bold text-text-primary">{group.name}</h3>
                                                                <p className="text-xs text-text-tertiary mt-0.5">{group.logs.length} Log Entries</p>
                                                            </div>
                                                        </div>
                                                        <button className="text-text-tertiary hover:text-text-primary p-1 rounded transition-colors">
                                                            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                            {isExpanded && group.logs.map((log) => (
                                                <tr
                                                    key={log.id}
                                                    onClick={() => handleRowClick(log)}
                                                    className="hover:bg-bg-tertiary/50 cursor-pointer transition-colors group bg-bg-secondary/30"
                                                >
                                                    <td className="pl-6">
                                                        <span className="text-[11px] font-mono font-semibold text-text-secondary bg-bg-tertiary px-2 py-1 rounded border border-border-medium tracking-wide">
                                                            {log.eventType}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <div className="text-[11px] font-mono text-text-tertiary truncate max-w-xs xl:max-w-md bg-bg-primary border border-border-subtle px-2 py-1 rounded">
                                                            {JSON.stringify(log.payload)}
                                                        </div>
                                                    </td>
                                                    <td className="text-sm text-text-secondary font-mono text-[11px]">{log.sensor?.hostname || 'N/A'}</td>
                                                    <td className="text-xs text-text-secondary font-mono">
                                                        {new Date(log.timestamp).toLocaleString()}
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
