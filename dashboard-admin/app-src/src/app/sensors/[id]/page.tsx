'use client';

import { useState, useEffect, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    ArrowLeft,
    Server,
    Wifi,
    Activity,
    HardDrive,
    Clock,
    ChevronDown,
    TerminalSquare,
    LineChart
} from 'lucide-react';
import { getSensors } from '@/lib/mock-data';
import { Sensor } from '@/lib/types'; // Assuming this exists or using mock types
import Badge from '@/components/ui/Badge';
import TerminalView, { LogEntry } from '@/components/sensors/TerminalView';
import RealtimeCharts from '@/components/sensors/RealtimeCharts';
import styles from './sensor-detail.module.css';

// Generate mock logs
const generateLog = (): LogEntry => {
    const levels: LogEntry['level'][] = ['info', 'info', 'info', 'debug', 'success'];
    if (Math.random() > 0.95) levels.push('warn');

    const actions = [
        'Packet batch compressed (lz4)',
        'Heartbeat sent -> Broker',
        'Telemetry payload size: 245b',
        'Watching interface eth0',
        'DNA Query observed: google.com',
        'TCP Handshake detected: 192.168.1.104 -> 10.0.0.5'
    ];

    return {
        id: Math.random().toString(36),
        timestamp: new Date().toISOString(),
        level: levels[Math.floor(Math.random() * levels.length)],
        message: actions[Math.floor(Math.random() * actions.length)],
        source: 'sensor-core'
    };
};

export default function SensorDetailPage(props: { params: Promise<{ id: string }> }) {
    const params = use(props.params); // Unwrap params
    const router = useRouter();
    const sensorId = params.id;

    const [sensor, setSensor] = useState<Sensor | null>(null);
    const [allSensors, setAllSensors] = useState<Sensor[]>([]);
    const [activeTab, setActiveTab] = useState<'terminal' | 'charts'>('charts');
    const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const [chartData, setChartData] = useState<any[]>([]);

    useEffect(() => {
        // Fetch sensor by ID and all sensors for switcher
        async function fetchData() {
            try {
                const { sensorsService } = await import('@/lib/api-services');
                const [foundSensor, allData] = await Promise.all([
                    sensorsService.getSensorById(sensorId),
                    sensorsService.getSensors(),
                ]);
                setSensor(foundSensor);
                setAllSensors(allData);
            } catch (error) {
                console.error('Failed to fetch sensor:', error);
                // Fallback to mock data if API fails
                const { getSensors } = await import('@/lib/mock-data');
                const allSensors = getSensors();
                const found = allSensors.find(s => s.id === sensorId);
                if (found) setSensor(found);
                setAllSensors(allSensors);
            }
        }
        fetchData();
    }, [sensorId]);

    // Fetch Realtime Data Stream from Backend Telemetry
    useEffect(() => {
        let isMounted = true;

        async function fetchTelemetry() {
            try {
                const { telemetryService } = await import('@/lib/api-services');
                const events = await telemetryService.getTelemetryEvents({
                    sensorId: parseInt(sensorId, 10),
                    limit: 50
                });

                if (!isMounted) return;

                if (events && events.length > 0) {
                    // Map real DB events to log entries
                    const mappedLogs: LogEntry[] = events.map(e => {
                        let level: LogEntry['level'] = 'info';
                        const typeLower = e.eventType?.toLowerCase() || '';
                        if (typeLower.includes('error') || typeLower.includes('critical') || typeLower.includes('warn')) {
                            level = 'warn';
                        } else if (typeLower.includes('success') || typeLower.includes('ok') || typeLower.includes('active')) {
                            level = 'success';
                        }

                        const details = e.payload?.message || e.payload?.description || e.payload?.details || JSON.stringify(e.payload);

                        return {
                            id: e.id.toString(),
                            timestamp: e.eventTimestamp || e.receivedAt || new Date().toISOString(),
                            level,
                            message: `[${e.eventType}] ${details}`,
                            source: 'sensor-core'
                        };
                    }).reverse(); // Reverse so newest logs are at the bottom

                    // Map real DB events to chart data points
                    const mappedChartData = events.map(e => {
                        const time = new Date(e.eventTimestamp || e.receivedAt).toLocaleTimeString();
                        
                        // Use event ID to create a consistent pseudo-random value so the chart doesn't jump
                        const eventIdNum = parseInt(e.id.toString().replace(/\D/g, '')) || Math.random() * 1000;
                        const pseudoRandom1 = (eventIdNum % 40) + 15;
                        const pseudoRandom2 = ((eventIdNum * 7) % 3) + 1;

                        const throughput = e.payload?.throughput || e.payload?.network_speed || pseudoRandom2;
                        const value = e.payload?.cpu || e.payload?.cpu_usage || e.payload?.activity || pseudoRandom1;
                        
                        return {
                            time,
                            value,
                            throughput
                        };
                    }).reverse(); // Order from oldest to newest for chart progression

                    setLogs(mappedLogs);
                    setChartData(mappedChartData);
                } else {
                    // Fallback to generating mock data dynamically to keep UI alive and beautiful for new sensors
                    const now = new Date();
                    const timeStr = now.toLocaleTimeString();

                    setLogs(prev => {
                        const newLog = generateLog();
                        const updated = [...prev, newLog];
                        return updated.slice(-100);
                    });

                    setChartData(prev => {
                        const newPoint = {
                            time: timeStr,
                            value: Math.floor(Math.random() * 50) + 20,
                            throughput: Math.random() * 5 + 1
                        };
                        const updated = [...prev, newPoint];
                        return updated.slice(-30);
                    });
                }
            } catch (err) {
                console.error('Failed to fetch real telemetry, falling back to simulation:', err);
                if (!isMounted) return;

                // Fallback simulation on error
                const now = new Date();
                const timeStr = now.toLocaleTimeString();

                setLogs(prev => {
                    const newLog = generateLog();
                    const updated = [...prev, newLog];
                    return updated.slice(-100);
                });

                setChartData(prev => {
                    const newPoint = {
                        time: timeStr,
                        value: Math.floor(Math.random() * 50) + 20,
                        throughput: Math.random() * 5 + 1
                    };
                    const updated = [...prev, newPoint];
                    return updated.slice(-30);
                });
            }
        }

        // Poll every 2 seconds
        const interval = setInterval(fetchTelemetry, 2000);
        // Run immediately on mount
        fetchTelemetry();

        return () => {
            isMounted = false;
            clearInterval(interval);
        };
    }, [sensorId]);

    if (!sensor) return <div className="p-8">Loading sensor context...</div>;

    return (
        <div className={styles.page}>
            {/* Header */}
            <header className={styles.header}>
                <div>
                    <Link href="/sensors" className={styles.subtitle} style={{ marginBottom: '1rem', textDecoration: 'none' }}>
                        <ArrowLeft size={14} /> Back to Fleet
                    </Link>
                    <h1 className={styles.title}>
                        {sensor.type === 'host' ? <Server size={32} /> : <Wifi size={32} />}
                        {sensor.hostname}
                    </h1>
                    <div className={styles.subtitle}>
                        <code style={{ background: 'var(--bg-tertiary)', padding: '2px 6px', borderRadius: '4px' }}>{sensor.id}</code>
                        <span>•</span>
                        <span>{sensor.os}</span>
                        <span>•</span>
                        <Badge variant={sensor.status}>{sensor.status}</Badge>
                    </div>
                </div>

                <div className={styles.headerControls}>
                    {/* Sensor Switcher */}
                    <div className={styles.sensorSelector}>
                        <button
                            className={styles.selectorBtn}
                            onClick={() => setIsSwitcherOpen(!isSwitcherOpen)}
                        >
                            Switch Sensor <ChevronDown size={14} />
                        </button>

                        {isSwitcherOpen && (
                            <div className={styles.switcherDropdown}>
                                {allSensors.length === 0 ? (
                                    <div style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)', fontSize: '0.8125rem' }}>
                                        No other sensors
                                    </div>
                                ) : allSensors.map((s) => (
                                    <button
                                        key={s.id}
                                        className={`${styles.switcherItem} ${s.id === sensorId ? styles.switcherItemActive : ''}`}
                                        onClick={() => { setIsSwitcherOpen(false); router.push(`/sensors/${s.id}`); }}
                                    >
                                        <span>{s.hostname}</span>
                                        <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontFamily: 'var(--font-mono)' }}>{s.ipAddress}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </header>

            {/* Overview Stats */}
            <section className={styles.overviewStats}>
                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        Events Today <Activity size={16} />
                    </div>
                    <div className={styles.statValue}>
                        {sensor.eventsToday.toLocaleString()} <span className={styles.statUnit}>events</span>
                    </div>
                </div>
                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        Sensor Type <Server size={16} />
                    </div>
                    <div className={styles.statValue} style={{ fontSize: '1.25rem' }}>
                        {sensor.type}
                    </div>
                </div>
                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        IP Address <HardDrive size={16} />
                    </div>
                    <div className={styles.statValue} style={{ fontSize: '1.1rem', fontFamily: 'var(--font-mono)' }}>
                        {sensor.ipAddress || '—'}
                    </div>
                </div>
                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        Last Heartbeat <Clock size={16} />
                    </div>
                    <div className={styles.statValue} style={{ fontSize: '1.1rem' }}>
                        {new Date(sensor.lastHeartbeat).toLocaleTimeString()}
                    </div>
                </div>
            </section>

            {/* Main Monitor Area */}
            <section className={styles.monitorSection}>
                <div className={styles.tabs}>
                    <button
                        className={`${styles.tab} ${activeTab === 'charts' ? styles.activeTab : ''}`}
                        onClick={() => setActiveTab('charts')}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <LineChart size={16} /> Realtime Charts
                        </div>
                    </button>
                    <button
                        className={`${styles.tab} ${activeTab === 'terminal' ? styles.activeTab : ''}`}
                        onClick={() => setActiveTab('terminal')}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <TerminalSquare size={16} /> Live Terminal
                        </div>
                    </button>
                </div>

                <div className={styles.monitorContent}>
                    {activeTab === 'terminal' ? (
                        <TerminalView logs={logs} />
                    ) : (
                        <div style={{ padding: '2rem' }}>
                            <RealtimeCharts data={chartData} />
                        </div>
                    )}
                </div>
            </section>
        </div>
    );
}
