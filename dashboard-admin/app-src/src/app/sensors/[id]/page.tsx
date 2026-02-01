'use client';

import { useState, useEffect, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    ArrowLeft,
    Server,
    Wifi,
    Activity,
    Cpu,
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
    const [activeTab, setActiveTab] = useState<'terminal' | 'charts'>('charts');
    const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const [chartData, setChartData] = useState<any[]>([]);

    useEffect(() => {
        // Fetch sensor by ID
        async function fetchSensor() {
            try {
                const { sensorsService } = await import('@/lib/api-services');
                const foundSensor = await sensorsService.getSensorById(sensorId);
                setSensor(foundSensor);
            } catch (error) {
                console.error('Failed to fetch sensor:', error);
                // Fallback to mock data if API fails
                const { getSensors } = await import('@/lib/mock-data');
                const allSensors = getSensors();
                const found = allSensors.find(s => s.id === sensorId);
                if (found) setSensor(found);
            }
        }
        fetchSensor();
    }, [sensorId]);

    // Simulate Realtime Data Stream
    useEffect(() => {
        const interval = setInterval(() => {
            const now = new Date();
            const timeStr = now.toLocaleTimeString();

            // 1. Add Log
            setLogs(prev => {
                const newLog = generateLog();
                const updated = [...prev, newLog];
                return updated.slice(-100); // Keep last 100
            });

            // 2. Add Chart Point
            setChartData(prev => {
                const newPoint = {
                    time: timeStr,
                    value: Math.floor(Math.random() * 50) + 20, // Activity
                    throughput: Math.random() * 5 + 1 // MB/s
                };
                const updated = [...prev, newPoint];
                return updated.slice(-30); // Keep last 30 data points (~30 sec)
            });

        }, 1000);

        return () => clearInterval(interval);
    }, []);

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
                                {/* Note: In production, fetch sensors from API here or use a context */}
                                {/* For now, keeping as is until full sensors list integration */}
                            </div>
                        )}
                    </div>
                </div>
            </header>

            {/* Overview Stats */}
            <section className={styles.overviewStats}>
                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        Events / Sec <Activity size={16} />
                    </div>
                    <div className={styles.statValue}>
                        42 <span className={styles.statUnit}>eps</span>
                    </div>
                </div>
                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        CPU Usage <Cpu size={16} />
                    </div>
                    <div className={styles.statValue}>
                        12% <span className={styles.statUnit}>avg</span>
                    </div>
                </div>
                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        Memory <HardDrive size={16} />
                    </div>
                    <div className={styles.statValue}>
                        254 <span className={styles.statUnit}>MB</span>
                    </div>
                </div>
                <div className={styles.statCard}>
                    <div className={styles.statHeader}>
                        Last Heartbeat <Clock size={16} />
                    </div>
                    <div className={styles.statValue} style={{ fontSize: '1.25rem' }}>
                        Just now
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
