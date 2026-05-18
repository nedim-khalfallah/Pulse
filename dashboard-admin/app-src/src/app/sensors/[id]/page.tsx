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
    LineChart,
    ShieldAlert,
    Layers,
    Cpu,
    CheckCircle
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
    const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);

    // Live reactive metrics states
    const [eventsTodayCount, setEventsTodayCount] = useState<number>(0);
    const [ingestionRate, setIngestionRate] = useState<number>(0);
    const [healthScore, setHealthScore] = useState<number>(100);
    const [timeSincePing, setTimeSincePing] = useState<string>('0s');

    // Use our custom real-time telemetry hook
    const { logs, chartData } = useSensorTelemetry(sensorId);

    // Fetch primary sensor metadata
    useEffect(() => {
        async function fetchData() {
            try {
                const { sensorsService } = await import('@/lib/api-services');
                const [foundSensor, allData] = await Promise.all([
                    sensorsService.getSensorById(sensorId),
                    sensorsService.getSensors(),
                ]);
                setSensor(foundSensor);
                setEventsTodayCount(foundSensor.eventsToday || 0);
                setAllSensors(allData);
            } catch (error) {
                console.error('Failed to fetch sensor:', error);
                const { getSensors } = await import('@/lib/mock-data');
                const allSensors = getSensors();
                const found = allSensors.find(s => s.id === sensorId);
                if (found) {
                    setSensor(found);
                    setEventsTodayCount(found.eventsToday || 0);
                }
                setAllSensors(allSensors);
            }
        }
        fetchData();
    }, [sensorId]);

    // 1. Reactive Events Today Increment
    const prevLogsLength = useRef(0);
    useEffect(() => {
        if (logs.length > prevLogsLength.current) {
            const diff = logs.length - prevLogsLength.current;
            if (eventsTodayCount > 0 && prevLogsLength.current > 0) {
                setEventsTodayCount(prev => prev + diff);
            }
        }
        prevLogsLength.current = logs.length;
    }, [logs, eventsTodayCount]);

    // 2. Real-time Ingestion Rate calculation
    useEffect(() => {
        if (chartData.length > 0) {
            const latestPoint = chartData[chartData.length - 1];
            setIngestionRate(latestPoint ? latestPoint.value : 0);
        }
    }, [chartData]);

    // 3. Real-time dynamic health score based on incoming error/critical logs
    useEffect(() => {
        if (logs.length === 0) {
            setHealthScore(100);
            return;
        }
        // Deduct health score if warning or critical logs are streaming in
        const errorLogs = logs.filter(log => {
            const lvl = String(log.level || '').toLowerCase();
            return lvl.includes('error') || lvl.includes('crit') || lvl.includes('fail');
        });
        const warnLogs = logs.filter(log => {
            const lvl = String(log.level || '').toLowerCase();
            return lvl.includes('warn');
        });
        
        const score = Math.max(10, 100 - (errorLogs.length * 12) - (warnLogs.length * 4));
        setHealthScore(score);
    }, [logs]);

    // 4. Live ping counter elapsed time
    useEffect(() => {
        if (!sensor) return;
        const interval = setInterval(() => {
            const diffMs = Date.now() - new Date(sensor.lastHeartbeat).getTime();
            const sec = Math.max(1, Math.floor(diffMs / 1000));
            if (sec < 60) {
                setTimeSincePing(`${sec}s ago`);
            } else {
                setTimeSincePing(`${Math.floor(sec / 60)}m ago`);
            }
        }, 1000);
        return () => clearInterval(interval);
    }, [sensor]);

    if (!sensor) return <div className="p-8 text-center text-gray-400">Loading sensor matrix...</div>;

    return (
        <div className={styles.page}>
            {/* Strict Global overrides to lock out SVG transitions */}
            <style jsx global>{`
                .recharts-curve {
                    transition: none !important;
                }
                .recharts-area {
                    transition: none !important;
                }
                .recharts-wrapper * {
                    transition: none !important;
                }
            `}</style>

            {/* Header Column */}
            <div>
                <Link href="/sensors" className={styles.backLink}>
                    <ArrowLeft size={12} /> BACK TO FLEET OVERVIEW
                </Link>
                <header className={styles.header}>
                    <div>
                        <h1 className={styles.title}>
                            {sensor.type === 'host' ? <Server size={28} /> : <Wifi size={28} />}
                            {sensor.hostname}
                        </h1>
                        <div className={styles.subtitle}>
                            <span>Platform: <strong>{sensor.os || 'Linux'}</strong></span>
                            <span>•</span>
                            <span>IP Address: <strong>{sensor.ipAddress || '—'}</strong></span>
                        </div>
                    </div>

                    {/* Selector Dropper */}
                    <div className={styles.sensorSelector}>
                        <button
                            className={styles.selectorBtn}
                            onClick={() => setIsSwitcherOpen(!isSwitcherOpen)}
                        >
                            Switch active node <ChevronDown size={14} />
                        </button>

                        {isSwitcherOpen && (
                            <div className={styles.switcherDropdown}>
                                {allSensors.length === 0 ? (
                                    <div style={{ padding: '8px 12px', color: 'var(--text-tertiary)', fontSize: '12px' }}>
                                        No nodes available
                                    </div>
                                ) : allSensors.map((s) => (
                                    <button
                                        key={s.id}
                                        className={`${styles.switcherItem} ${s.id === sensorId ? styles.switcherItemActive : ''}`}
                                        onClick={() => { setIsSwitcherOpen(false); router.push(`/sensors/${s.id}`); }}
                                    >
                                        <span>{s.hostname}</span>
                                        <span style={{ fontSize: '10px', color: 'var(--text-tertiary)' }}>{s.status}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </header>
            </div>

            {/* Overview KPIs Grid */}
            <section className={styles.kpiGrid}>
                {/* 1. Live Ingestion Ingress */}
                <div className={styles.kpiCard}>
                    <div className={styles.kpiIcon}><Activity size={20} /></div>
                    <div className={styles.kpiContent}>
                        <div className={styles.kpiValue}>{ingestionRate.toFixed(1)}/s</div>
                        <div className={styles.kpiLabel}>Ingestion Rate</div>
                    </div>
                </div>

                {/* 2. Events Count Today */}
                <div className={styles.kpiCard}>
                    <div className={styles.kpiIcon}><Layers size={20} /></div>
                    <div className={styles.kpiContent}>
                        <div className={styles.kpiValue}>{(eventsTodayCount / 1000).toFixed(1)}k</div>
                        <div className={styles.kpiLabel}>Events Today</div>
                    </div>
                </div>

                {/* 3. Dynamic Health Indicator */}
                <div className={styles.kpiCard}>
                    <div className={styles.kpiIcon} style={{ background: healthScore < 80 ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)', color: healthScore < 80 ? 'var(--status-critical)' : 'var(--status-success)' }}>
                        {healthScore < 80 ? <ShieldAlert size={20} /> : <CheckCircle size={20} />}
                    </div>
                    <div className={styles.kpiContent}>
                        <div className={styles.kpiValue} style={{ color: healthScore < 80 ? 'var(--status-critical)' : 'var(--text-primary)' }}>
                            {healthScore}%
                        </div>
                        <div className={styles.kpiLabel}>Agent Health Score</div>
                    </div>
                </div>

                {/* 4. Telemetry Ping Heartbeat */}
                <div className={styles.kpiCard}>
                    <div className={styles.kpiIcon}><Clock size={20} /></div>
                    <div className={styles.kpiContent}>
                        <div className={styles.kpiValue}>{timeSincePing}</div>
                        <div className={styles.kpiLabel}>Heartbeat Response</div>
                    </div>
                </div>
            </section>

            {/* Split Panel Visualization Layout */}
            <section className={styles.splitLayout}>
                {/* Left Side: Metadata Health Profile */}
                <div className={styles.detailsCard}>
                    <div className={styles.cardTitle}>
                        <Cpu size={14} /> Node Specifications
                    </div>
                    <div className={styles.detailsList}>
                        <div className={styles.detailsRow}>
                            <span className={styles.detailsLabel}>Node UUID</span>
                            <span className={`${styles.detailsValue} ${styles.detailsMono}`}>{sensor.id}</span>
                        </div>
                        <div className={styles.detailsRow}>
                            <span className={styles.detailsLabel}>OS Distribution</span>
                            <span className={styles.detailsValue}>{sensor.os || 'Linux Kernel'}</span>
                        </div>
                        <div className={styles.detailsRow}>
                            <span className={styles.detailsLabel}>IP Address</span>
                            <span className={`${styles.detailsValue} ${styles.detailsMono}`}>{sensor.ipAddress || '—'}</span>
                        </div>
                        <div className={styles.detailsRow}>
                            <span className={styles.detailsLabel}>Collector Type</span>
                            <span className={styles.detailsValue} style={{ textTransform: 'capitalize' }}>
                                {sensor.type} Probe
                            </span>
                        </div>
                        <div className={styles.detailsRow}>
                            <span className={styles.detailsLabel}>Ingress Status</span>
                            <span className={styles.detailsValue}>
                                <Badge variant={sensor.status}>{sensor.status}</Badge>
                            </span>
                        </div>
                        <div className={styles.detailsRow}>
                            <span className={styles.detailsLabel}>Ingest Volume Today</span>
                            <span className={styles.detailsValue}>{eventsTodayCount.toLocaleString()} events</span>
                        </div>
                        <div className={styles.detailsRow}>
                            <span className={styles.detailsLabel}>Last Connection Sync</span>
                            <span className={styles.detailsValue}>{new Date(sensor.lastHeartbeat).toLocaleTimeString()}</span>
                        </div>
                    </div>
                </div>

                {/* Right Side: Security Monitoring Deck */}
                <div className={styles.telemetryDeck}>
                    {/* Live Analytics Ingestion Area */}
                    <div className={styles.monitoringCard}>
                        <div className={styles.cardTitle} style={{ marginBottom: '1.5rem' }}>
                            <LineChart size={14} /> Real-Time Telemetry Rate (Events/s)
                        </div>
                        <div className={styles.chartContainer}>
                            <RealtimeCharts data={chartData} />
                        </div>
                    </div>

                    {/* Live Console Logs Terminal Area */}
                    <div className={styles.monitoringCard}>
                        <div className={styles.cardTitle} style={{ marginBottom: '1.25rem' }}>
                            <TerminalSquare size={14} /> Live Security Log Stream
                        </div>
                        <div className={styles.terminalContainer}>
                            <TerminalView logs={logs} />
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
}
