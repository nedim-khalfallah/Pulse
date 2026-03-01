'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { LayoutGrid, Table as TableIcon, Server, Wifi, Activity, Clock, List, Search, Power, PowerOff, Trash2 } from 'lucide-react';
import { sensorsService } from '@/lib/api-services';
import Badge from '@/components/ui/Badge';
import Table from '@/components/ui/Table';
import { Sensor } from '@/lib/types';
import styles from './sensors.module.css';

export default function SensorsPage() {
    const router = useRouter();
    const [viewMode, setViewMode] = useState<'card' | 'table' | 'list'>('card');
    const [sensors, setSensors] = useState<Sensor[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [actionLoading, setActionLoading] = useState<string | null>(null);
    const [confirmDelete, setConfirmDelete] = useState<Sensor | null>(null);

    // Fetch sensors from backend
    useEffect(() => {
        fetchSensors();
    }, []);

    async function fetchSensors() {
        try {
            const data = await sensorsService.getSensors();
            setSensors(data);
        } catch (error) {
            console.error('Failed to fetch sensors:', error);
            // Fallback to mock data
            const { getSensors } = await import('@/lib/mock-data');
            setSensors(getSensors());
        } finally {
            setIsLoading(false);
        }
    }

    const filteredSensors = useMemo(() => {
        return sensors.filter((s) => {
            const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
            const q = search.toLowerCase();
            const matchesSearch = !q ||
                s.hostname.toLowerCase().includes(q) ||
                s.id.toLowerCase().includes(q) ||
                (s.ipAddress || '').toLowerCase().includes(q) ||
                (s.os || '').toLowerCase().includes(q);
            return matchesStatus && matchesSearch;
        });
    }, [sensors, search, statusFilter]);

    const handleSensorClick = (id: string) => {
        router.push(`/sensors/${id}`);
    };

    const handleToggleStatus = async (sensor: Sensor, e: React.MouseEvent) => {
        e.stopPropagation();
        const isActive = sensor.status === 'online';
        setActionLoading(sensor.id);
        try {
            if (isActive) {
                await sensorsService.disableSensor(sensor.id);
            } else {
                await sensorsService.enableSensor(sensor.id);
            }
            await fetchSensors();
        } catch (err) {
            console.error('Failed to toggle sensor status:', err);
        } finally {
            setActionLoading(null);
        }
    };

    const handleDeleteConfirm = async () => {
        if (!confirmDelete) return;
        setActionLoading(confirmDelete.id);
        try {
            await sensorsService.deleteSensor(confirmDelete.id);
            await fetchSensors();
        } catch (err) {
            console.error('Failed to delete sensor:', err);
        } finally {
            setActionLoading(null);
            setConfirmDelete(null);
        }
    };

    const tableColumns = [
        { key: 'id', label: 'ID', sortable: true },
        { key: 'hostname', label: 'Hostname', sortable: true },
        {
            key: 'type',
            label: 'Type',
            sortable: true,
            render: (sensor: Sensor) => sensor.type,
        },
        {
            key: 'status',
            label: 'Status',
            sortable: true,
            render: (sensor: Sensor) => <Badge variant={sensor.status}>{sensor.status}</Badge>,
        },
        { key: 'os', label: 'OS', sortable: true },
        {
            key: 'eventsToday',
            label: 'Events Today',
            sortable: true,
            render: (sensor: Sensor) => sensor.eventsToday.toLocaleString(),
        },
    ];

    const sensorActions = (sensor: Sensor) => {
        const isActive = sensor.status === 'online';
        const isProcessing = actionLoading === sensor.id;
        return (
            <div className={styles.actionButtons}>
                <button
                    className={styles.actionBtn}
                    title="View Details"
                    onClick={(e) => { e.stopPropagation(); handleSensorClick(sensor.id); }}
                >
                    <Activity size={14} />
                </button>
                <button
                    className={`${styles.actionBtn} ${isActive ? styles.actionBtnWarning : styles.actionBtnSuccess}`}
                    title={isActive ? 'Disable Sensor' : 'Enable Sensor'}
                    disabled={isProcessing}
                    onClick={(e) => handleToggleStatus(sensor, e)}
                >
                    {isActive ? <PowerOff size={14} /> : <Power size={14} />}
                </button>
                <button
                    className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                    title="Delete Sensor"
                    disabled={isProcessing}
                    onClick={(e) => { e.stopPropagation(); setConfirmDelete(sensor); }}
                >
                    <Trash2 size={14} />
                </button>
            </div>
        );
    };

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>Network Sensors</h1>
                    <p className={styles.subtitle}>Monitor sensor health and activity</p>
                </div>
                <div className={styles.viewToggle}>
                    <button
                        className={`${styles.toggleBtn} ${viewMode === 'card' ? styles.active : ''}`}
                        onClick={() => setViewMode('card')}
                    >
                        <LayoutGrid size={16} />
                        Cards
                    </button>
                    <button
                        className={`${styles.toggleBtn} ${viewMode === 'list' ? styles.active : ''}`}
                        onClick={() => setViewMode('list')}
                    >
                        <List size={16} />
                        List
                    </button>
                    <button
                        className={`${styles.toggleBtn} ${viewMode === 'table' ? styles.active : ''}`}
                        onClick={() => setViewMode('table')}
                    >
                        <TableIcon size={16} />
                        Table
                    </button>
                </div>
            </div>

            {/* Summary counts */}
            <div className={styles.summary}>
                <div className={styles.summaryCard}>
                    <div className={styles.summaryValue}>{sensors.filter(s => s.status === 'online').length}</div>
                    <div className={styles.summaryLabel}>Online</div>
                </div>
                <div className={styles.summaryCard}>
                    <div className={styles.summaryValue}>{sensors.filter(s => s.status === 'degraded').length}</div>
                    <div className={styles.summaryLabel}>Degraded</div>
                </div>
                <div className={styles.summaryCard}>
                    <div className={styles.summaryValue}>{sensors.filter(s => s.status === 'offline').length}</div>
                    <div className={styles.summaryLabel}>Offline</div>
                </div>
            </div>

            {/* Search + Filter bar */}
            <div className={styles.filterBar}>
                <div className={styles.searchWrapper}>
                    <Search size={15} className={styles.searchIcon} />
                    <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Search by hostname, ID, IP..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
                <select
                    className={styles.filterSelect}
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                >
                    <option value="all">All Statuses</option>
                    <option value="online">Online</option>
                    <option value="degraded">Degraded</option>
                    <option value="offline">Offline</option>
                </select>
                <span className={styles.filterCount}>
                    {filteredSensors.length} of {sensors.length} sensors
                </span>
            </div>

            {isLoading ? (
                <div className={styles.loadingState}>Loading sensors...</div>
            ) : filteredSensors.length === 0 ? (
                <div className={styles.emptyState}>No sensors match your filters.</div>
            ) : viewMode === 'card' ? (
                <div className={styles.sensorsGrid}>
                    {filteredSensors.map((sensor) => {
                        const isActive = sensor.status === 'online';
                        const isProcessing = actionLoading === sensor.id;
                        return (
                            <div key={sensor.id} className={styles.sensorCard} onClick={() => handleSensorClick(sensor.id)}>
                                <div className={styles.sensorHeader}>
                                    <div className={styles.sensorIcon}>
                                        {sensor.type === 'host' ? <Server size={18} /> : <Wifi size={18} />}
                                    </div>
                                    <Badge variant={sensor.status}>{sensor.status}</Badge>
                                </div>

                                <div className={styles.sensorBody}>
                                    <h3 className={styles.sensorName}>{sensor.hostname}</h3>
                                    <div className={styles.sensorId}>{sensor.id}</div>
                                    <div className={styles.sensorOS}>{sensor.os}</div>
                                </div>

                                <div className={styles.sensorMetrics}>
                                    <div className={styles.metric}>
                                        <Activity size={14} />
                                        <span>{sensor.eventsToday.toLocaleString()} events</span>
                                    </div>
                                    <div className={styles.metric}>
                                        <Clock size={14} />
                                        <span>{new Date(sensor.lastHeartbeat).toLocaleTimeString()}</span>
                                    </div>
                                </div>

                                <div className={styles.sensorFooter}>
                                    <span className={styles.sensorIP}>{sensor.ipAddress}</span>
                                    <div className={styles.cardActions}>
                                        <button
                                            className={`${styles.cardActionBtn} ${isActive ? styles.actionBtnWarning : styles.actionBtnSuccess}`}
                                            title={isActive ? 'Disable' : 'Enable'}
                                            disabled={isProcessing}
                                            onClick={(e) => handleToggleStatus(sensor, e)}
                                        >
                                            {isActive ? <PowerOff size={13} /> : <Power size={13} />}
                                        </button>
                                        <button
                                            className={`${styles.cardActionBtn} ${styles.actionBtnDanger}`}
                                            title="Delete"
                                            disabled={isProcessing}
                                            onClick={(e) => { e.stopPropagation(); setConfirmDelete(sensor); }}
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : viewMode === 'list' ? (
                <div className={styles.sensorsList}>
                    {filteredSensors.map((sensor) => {
                        const isActive = sensor.status === 'online';
                        const isProcessing = actionLoading === sensor.id;
                        return (
                            <div key={sensor.id} className={styles.sensorListItem} onClick={() => handleSensorClick(sensor.id)}>
                                <div className={`${styles.statusDot} ${styles[sensor.status]}`} />

                                <div className={styles.listIcon}>
                                    {sensor.type === 'host' ? <Server size={20} /> : <Wifi size={20} />}
                                </div>

                                <div className={styles.listContent}>
                                    <div className={styles.listHeader}>
                                        <h3 className={styles.listName}>{sensor.hostname}</h3>
                                        <span className={styles.listIp}>{sensor.ipAddress}</span>
                                    </div>
                                    <div className={styles.listMeta}>
                                        <span>ID: {sensor.id}</span>
                                        <span className={styles.separator}>•</span>
                                        <span>{sensor.os}</span>
                                    </div>
                                </div>

                                <div className={styles.listMetrics}>
                                    <div className={styles.listMetric}>
                                        <Activity size={14} />
                                        {sensor.eventsToday.toLocaleString()}
                                    </div>
                                    <Badge variant={sensor.status}>{sensor.status}</Badge>
                                </div>

                                <div className={styles.listActions}>
                                    <button
                                        className={`${styles.actionBtn} ${isActive ? styles.actionBtnWarning : styles.actionBtnSuccess}`}
                                        title={isActive ? 'Disable' : 'Enable'}
                                        disabled={isProcessing}
                                        onClick={(e) => handleToggleStatus(sensor, e)}
                                    >
                                        {isActive ? <PowerOff size={14} /> : <Power size={14} />}
                                    </button>
                                    <button
                                        className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                                        title="Delete"
                                        disabled={isProcessing}
                                        onClick={(e) => { e.stopPropagation(); setConfirmDelete(sensor); }}
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <Table
                    data={filteredSensors}
                    columns={tableColumns}
                    onRowClick={(sensor) => handleSensorClick(sensor.id)}
                    actions={sensorActions}
                />
            )}

            {/* Delete Confirmation Modal */}
            {confirmDelete && (
                <div className={styles.modalOverlay} onClick={() => setConfirmDelete(null)}>
                    <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                        <h3 className={styles.modalTitle}>Delete Sensor</h3>
                        <p className={styles.modalBody}>
                            Are you sure you want to delete <strong>{confirmDelete.hostname}</strong>?
                            This action cannot be undone.
                        </p>
                        <div className={styles.modalActions}>
                            <button className={styles.cancelBtn} onClick={() => setConfirmDelete(null)}>
                                Cancel
                            </button>
                            <button
                                className={styles.deleteBtn}
                                disabled={actionLoading === confirmDelete.id}
                                onClick={handleDeleteConfirm}
                            >
                                {actionLoading === confirmDelete.id ? 'Deleting...' : 'Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
