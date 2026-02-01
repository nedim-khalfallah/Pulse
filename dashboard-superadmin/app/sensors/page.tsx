'use client';

import { useEffect, useState } from 'react';
import { Radio, Search, Filter, Power, PowerOff } from 'lucide-react';
import { sensorsService, clientsService } from '@/lib/api-services';

interface Sensor {
    id: string;
    hostname: string;
    sensorType: string;
    status: string;
    ipAddress: string;
    lastSeenAt: string;
    client: { id: string; name: string };
}

export default function SensorsPage() {
    const [sensors, setSensors] = useState<Sensor[]>([]);
    const [clients, setClients] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterClient, setFilterClient] = useState('');
    const [filterStatus, setFilterStatus] = useState('');

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        try {
            const [sensorsData, clientsData] = await Promise.all([
                sensorsService.getAll(),
                clientsService.getAll(),
            ]);
            setSensors(sensorsData);
            setClients(clientsData);
        } catch (error) {
            console.error('Failed to fetch data:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleToggleStatus = async (sensorId: number, currentStatus: string) => {
        try {
            if (currentStatus === 'active') {
                await sensorsService.disable(sensorId);
            } else {
                await sensorsService.enable(sensorId);
            }
            fetchData();
        } catch (error) {
            console.error('Failed to update sensor status:', error);
        }
    };

    const filteredSensors = sensors.filter(sensor => {
        const matchesSearch = sensor.hostname.toLowerCase().includes(searchTerm.toLowerCase()) ||
            sensor.ipAddress?.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesClient = !filterClient || sensor.client?.id === filterClient;
        const matchesStatus = !filterStatus || sensor.status === filterStatus;
        return matchesSearch && matchesClient && matchesStatus;
    });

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
                    <h1 className="text-3xl font-bold text-text-primary">Sensors Management</h1>
                    <p className="text-text-secondary mt-1">Monitor and manage sensor fleet health</p>
                </div>
            </div>

            {/* Filters */}
            <div className="card p-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="relative">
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
                    <div className="relative">
                        <select
                            value={filterStatus}
                            onChange={(e) => setFilterStatus(e.target.value)}
                            className="w-full"
                        >
                            <option value="">All Statuses</option>
                            <option value="active">Online</option>
                            <option value="inactive">Offline</option>
                            <option value="degraded">Degraded</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* Sensors Table */}
            <div className="card overflow-hidden">
                <table>
                    <thead>
                        <tr>
                            <th>Sensor Details</th>
                            <th>Organization</th>
                            <th>Type</th>
                            <th>Status</th>
                            <th>Last Heartbeat</th>
                            <th className="text-right">Control</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredSensors.map((sensor) => (
                            <tr key={sensor.id}>
                                <td>
                                    <div className="flex items-center">
                                        <div className="w-10 h-10 rounded-[var(--radius-md)] bg-bg-tertiary border border-border-medium flex items-center justify-center mr-3">
                                            <Radio className="h-5 w-5 text-text-secondary" />
                                        </div>
                                        <div>
                                            <div className="text-sm font-medium text-text-primary">{sensor.hostname}</div>
                                            <div className="text-xs text-text-tertiary font-mono">{sensor.ipAddress}</div>
                                        </div>
                                    </div>
                                </td>
                                <td>
                                    <span className="text-sm text-text-secondary font-medium">
                                        {sensor.client?.name || 'Unknown'}
                                    </span>
                                </td>
                                <td>
                                    <span className="text-xs uppercase tracking-wider font-semibold text-text-tertiary bg-bg-tertiary px-2 py-1 rounded">
                                        {sensor.sensorType}
                                    </span>
                                </td>
                                <td>
                                    <span className={`px-2 py-0.5 inline-flex text-xs font-semibold rounded-full border ${sensor.status === 'active'
                                        ? 'bg-status-success/10 text-status-success border-status-success/20'
                                        : sensor.status === 'inactive'
                                            ? 'bg-status-critical/10 text-status-critical border-status-critical/20'
                                            : 'bg-status-warning/10 text-status-warning border-status-warning/20'
                                        }`}>
                                        {sensor.status === 'active' ? 'Online' : sensor.status === 'inactive' ? 'Offline' : sensor.status}
                                    </span>
                                </td>
                                <td className="text-text-secondary text-xs">
                                    {new Date(sensor.lastSeenAt).toLocaleString()}
                                </td>
                                <td className="text-right">
                                    <button
                                        onClick={() => handleToggleStatus(parseInt(sensor.id), sensor.status)}
                                        className={`btn btn-secondary text-xs p-2 ${sensor.status === 'active'
                                            ? 'hover:text-status-critical hover:border-status-critical'
                                            : 'hover:text-status-success hover:border-status-success'
                                            }`}
                                        title={sensor.status === 'active' ? "Disable Sensor" : "Enable Sensor"}
                                    >
                                        {sensor.status === 'active' ? (
                                            <PowerOff className="w-4 h-4" />
                                        ) : (
                                            <Power className="w-4 h-4" />
                                        )}
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>

                {filteredSensors.length === 0 && (
                    <div className="p-12 text-center">
                        <Radio className="w-12 h-12 text-border-strong mx-auto mb-3" />
                        <h3 className="text-text-secondary font-medium">No sensors found</h3>
                        <p className="text-text-tertiary text-sm mt-1">Try adjusting filters or search query</p>
                    </div>
                )}
            </div>
        </div>
    );
}
