'use client';

import { useState, useEffect, use, useRef } from 'react';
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
import Badge from '@/components/ui/Badge';
import TerminalView from '@/components/sensors/TerminalView';
import RealtimeCharts from '@/components/sensors/RealtimeCharts';
import { useSensorTelemetry } from '@/hooks/useSensorTelemetry';
import styles from './sensor-detail.module.css';

export default function SensorDetailPage(props: { params: Promise<{ id: string }> }) {
    const params = use(props.params); // Unwrap params
    const router = useRouter();
    const sensorId = params.id;

    const [sensor, setSensor] = useState<any | null>(null);
    const [allSensors, setAllSensors] = useState<any[]>([]);
    const [activeTab, setActiveTab] = useState<'terminal' | 'charts'>('charts');
    const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
    
    // Live reactive events counter
    const [realtimeEventsCount, setRealtimeEventsCount] = useState<number>(0);

    // Use our custom real-time telemetry hook
    const { logs, chartData } = useSensorTelemetry(sensorId);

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
                setRealtimeEventsCount(foundSensor.eventsToday || 0);
                setAllSensors(allData);
            } catch (error) {
                console.error('Failed to fetch sensor:', error);
                // Fallback to mock data if API fails
                const { getSensors } = await import('@/lib/mock-data');
                const allSensors = getSensors();
                const found = allSensors.find(s => s.id === sensorId);
                if (found) {
                    setSensor(found);
                    setRealtimeEventsCount(found.eventsToday || 0);
                }
                setAllSensors(allSensors);
            }
        }
        fetchData();
    }, [sensorId]);

    // Track stream increments to increase the "Events Today" metrics dynamically
    const prevLogsLength = useRef(0);
    useEffect(() => {
        if (logs.length > prevLogsLength.current) {
            const diff = logs.length - prevLogsLength.current;
            // Only increment if we have already loaded the initial eventsCount
            if (realtimeEventsCount > 0 && prevLogsLength.current > 0) {
                setRealtimeEventsCount(prev => prev + diff);
            }
        }
        prevLogsLength.current = logs.length;
    }, [logs, realtimeEventsCount]);

    if (!sensor) return <div className="p-8 text-center text-gray-400">Loading premium sensor environment...</div>;

    return (
        <div className={styles.page}>
            {/* Global style override to disable chart paths transition strictly */}
            <style jsx global>{`
                .no-transition path {
                    transition: none !important;
                    animation: none !important;
                }
                .recharts-curve {
                    transition: none !important;
                }
            `}</style>

            {/* Back Navigation & Selector Header */}
            <div>
                <Link href="/sensors" className={styles.backLink}>
                    <ArrowLeft size={16} /> Back to Fleet Inventory
                </Link>
                
                <header className={styles.header}>
                    <div>
                        <h1 className={styles.title}>
                            {sensor.type === 'host' ? <Server size={32} /> : <Wifi size={32} />}
                            {sensor.hostname}
                        </h1>
                        <div className={styles.subtitle}>
                            <span className={styles.sensorId}>{sensor.id}</span>
                            <span>•</span>
                            <span>{sensor.os || 'Linux'}</span>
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
                                Switch Active Node <ChevronDown size={14} />
                            </button>

                            {isSwitcherOpen && (
                                <div className={styles.switcherDropdown}>
                                    {allSensors.length === 0 ? (
                                        <div style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)', fontSize: '0.8125rem' }}>
                                            No other sensors available
                                        </div>
                                    ) : allSensors.map((s) => (
                                        <button
                                            key={s.id}
                                            className={`${styles.switcherItem} ${s.id === sensorId ? styles.switcherItemActive : ''}`}
                                            onClick={() => { setIsSwitcherOpen(false); router.push(`/sensors/${s.id}`); }}
                                        >
                                            <div className={styles.switcherItemHeader}>
                                                <span className={styles.switcherName}>{s.hostname}</span>
                                                <span className={styles.switcherDot} style={{ background: s.status === 'online' ? 'var(--status-success)' : 'var(--status-error)' }} />
                                            </div>
                                            <span className={styles.switcherId}>{s.ipAddress || '—'}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </header>
            </div>

            {/* Overview Stats Grid */}
            <section className={styles.overviewStats}>
                {/* Real-time reactive card with eventsPulse glowing indicator */}
                <div className={styles.statCard}>
                    <div className={styles.eventsPulse} />
                    <div className={styles.statHeader}>
                        Events Telemetry Stream <Activity size={16} />
                    </div>
                    <div className={styles.statValue}>
                        {realtimeEventsCount.toLocaleString()} <span className={styles.statUnit}>today</span>
                    </div>
                </div>

                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        Sensor Environment <Server size={16} />
                    </div>
                    <div className={styles.statValue} style={{ fontSize: '1.25rem', textTransform: 'capitalize' }}>
                        {sensor.type} Agent
                    </div>
                </div>

                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        Node IP Address <HardDrive size={16} />
                    </div>
                    <div className={styles.statValue} style={{ fontSize: '1.25rem', fontFamily: 'var(--font-mono)' }}>
                        {sensor.ipAddress || '—'}
                    </div>
                </div>

                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        Last Telemetry Ping <Clock size={16} />
                    </div>
                    <div className={styles.statValue} style={{ fontSize: '1.25rem' }}>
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
                        <LineChart size={16} /> Stream Charts
                    </button>
                    <button
                        className={`${styles.tab} ${activeTab === 'terminal' ? styles.activeTab : ''}`}
                        onClick={() => setActiveTab('terminal')}
                    >
                        <TerminalSquare size={16} /> Terminal Console
                    </button>
                </div>

                <div className={`${styles.monitorContent} no-transition`}>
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
