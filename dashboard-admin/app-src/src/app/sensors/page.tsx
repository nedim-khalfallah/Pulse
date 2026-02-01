'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LayoutGrid, Table as TableIcon, Server, Wifi, Activity, Clock, List } from 'lucide-react';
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

    // Fetch sensors from backend
    useEffect(() => {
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
        fetchSensors();
    }, []);

    const handleSensorClick = (id: string) => {
        router.push(`/sensors/${id}`);
    };

    const tableColumns = [
        {
            key: 'id',
            label: 'ID',
            sortable: true,
        },
        {
            key: 'hostname',
            label: 'Hostname',
            sortable: true,
        },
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
        {
            key: 'os',
            label: 'OS',
            sortable: true,
        },
        {
            key: 'eventsToday',
            label: 'Events Today',
            sortable: true,
            render: (sensor: Sensor) => sensor.eventsToday.toLocaleString(),
        },
    ];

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

            {viewMode === 'card' ? (
                <div className={styles.sensorsGrid}>
                    {sensors.map((sensor) => (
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
                            </div>
                        </div>
                    ))}
                </div>
            ) : viewMode === 'list' ? (
                <div className={styles.sensorsList}>
                    {sensors.map((sensor) => (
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
                        </div>
                    ))}
                </div>
            ) : (
                <Table
                    data={sensors}
                    columns={tableColumns}
                    onRowClick={(sensor) => handleSensorClick(sensor.id)}
                    actions={(sensor) => (
                        <div className={styles.actionButtons}>
                            <button
                                className={styles.actionBtn}
                                title="View Details"
                                onClick={(e) => { e.stopPropagation(); handleSensorClick(sensor.id); }}
                            >
                                <Activity size={14} />
                            </button>
                            <button className={styles.actionBtn} title="Restart Sensor" onClick={(e) => e.stopPropagation()}>
                                <Server size={14} />
                            </button>
                        </div>
                    )}
                />
            )}
        </div>
    );
}
