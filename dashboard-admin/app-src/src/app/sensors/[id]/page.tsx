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
    ShieldAlert,
    Layers,
    Cpu,
    CheckCircle,
    ListFilter,
    ShieldCheck,
    AlertTriangle,
    Eye
} from 'lucide-react';
import Badge from '@/components/ui/Badge';
import AlertModal from '@/components/ui/AlertModal';
import { sensorsService, alertsService, telemetryService } from '@/lib/api-services';
import styles from './sensor-detail.module.css';

export default function SensorDetailPage(props: { params: Promise<{ id: string }> }) {
    const params = use(props.params); // Unwrap params
    const router = useRouter();
    const sensorId = params.id;

    const [sensor, setSensor] = useState<any | null>(null);
    const [allSensors, setAllSensors] = useState<any[]>([]);
    const [recentAlerts, setRecentAlerts] = useState<any[]>([]);
    const [recentTelemetry, setRecentTelemetry] = useState<any[]>([]);
    const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
    const [selectedAlert, setSelectedAlert] = useState<any | null>(null);
    const [actionLoading, setActionLoading] = useState<string | null>(null);

    // Acknowledge a single alert
    const handleAcknowledge = async (alert: any, e?: React.MouseEvent) => {
        e?.stopPropagation();
        if (actionLoading || alert.status === 'acknowledged') return;
        setActionLoading(alert.id);
        try {
            await alertsService.updateAlertStatus(alert.id, 'acknowledged');
            setRecentAlerts(prev =>
                prev.map(a => a.id === alert.id ? { ...a, status: 'acknowledged' as const } : a)
            );
            if (selectedAlert?.id === alert.id) {
                setSelectedAlert(prev => prev ? { ...prev, status: 'acknowledged' as const } : null);
            }
        } catch (error) {
            console.error('Failed to acknowledge alert:', error);
        } finally {
            setActionLoading(null);
        }
    };

    // Dismiss a single alert
    const handleDismiss = async (alert: any, e?: React.MouseEvent) => {
        e?.stopPropagation();
        if (actionLoading || alert.status === 'dismissed') return;
        setActionLoading(alert.id);
        try {
            await alertsService.updateAlertStatus(alert.id, 'false_positive');
            setRecentAlerts(prev =>
                prev.map(a => a.id === alert.id ? { ...a, status: 'dismissed' as const } : a)
            );
            if (selectedAlert?.id === alert.id) {
                setSelectedAlert(prev => prev ? { ...prev, status: 'dismissed' as const } : null);
            }
        } catch (error) {
            console.error('Failed to dismiss alert:', error);
        } finally {
            setActionLoading(null);
        }
    };

    // Live reactive metrics states
    const [eventsTodayCount, setEventsTodayCount] = useState<number>(0);
    const [ingestionRate, setIngestionRate] = useState<number>(0);
    const [healthScore, setHealthScore] = useState<number>(100);
    const [timeSincePing, setTimeSincePing] = useState<string>('0s');

    // Ref to calculate accurate ingestion rate
    const prevEventsCount = useRef<number | null>(null);

    // Main 3-second polling hook for database synchronization
    useEffect(() => {
        let isMounted = true;

        async function syncBackendData() {
            try {
                // Fetch latest state from backend database
                const [latestSensor, allData, alertsData, telemetryData] = await Promise.all([
                    sensorsService.getSensorById(sensorId),
                    sensorsService.getSensors(),
                    alertsService.getAlerts({ sensorId, pageSize: 5 }),
                    telemetryService.getTelemetryEvents({ sensorId: +sensorId, limit: 5 })
                ]);

                if (!isMounted) return;

                // Sync Sensor State
                setSensor(latestSensor);
                setAllSensors(allData);
                setRecentAlerts(alertsData.alerts || []);
                setRecentTelemetry(telemetryData || []);

                const currentCount = latestSensor.eventsToday || 0;
                setEventsTodayCount(currentCount);

                // Calculate accurate backend ingestion rate based on 3-second delta
                if (prevEventsCount.current !== null) {
                    const delta = Math.max(0, currentCount - prevEventsCount.current);
                    // Smooth division by 3s polling interval
                    setIngestionRate(delta / 3);
                } else {
                    setIngestionRate(latestSensor.status === 'online' ? 2.4 : 0);
                }
                prevEventsCount.current = currentCount;

            } catch (error) {
                console.error('Failed to sync backend details:', error);
                // Fallback to mock data on error
                if (!sensor) {
                    const { getSensors } = await import('@/lib/mock-data');
                    const mockSensors = getSensors();
                    const found = mockSensors.find(s => s.id === sensorId);
                    if (found) {
                        setSensor(found);
                        setEventsTodayCount(found.eventsToday || 0);
                    }
                    setAllSensors(mockSensors);
                }
            }
        }

        // Run immediately on mount
        syncBackendData();

        // Establish the clean 3-second dashboard heartbeat interval
        const pollInterval = setInterval(syncBackendData, 3000);

        return () => {
            isMounted = false;
            clearInterval(pollInterval);
        };
    }, [sensorId]);

    // Dynamic Client Health Score Scanner based on recent incident alert levels
    useEffect(() => {
        if (recentAlerts.length === 0) {
            setHealthScore(100);
            return;
        }
        const criticalCount = recentAlerts.filter(a => a.severity === 'critical').length;
        const highCount = recentAlerts.filter(a => a.severity === 'high').length;
        const warningCount = recentAlerts.filter(a => a.severity === 'medium' || a.severity === 'low').length;

        const score = Math.max(20, 100 - (criticalCount * 15) - (highCount * 8) - (warningCount * 3));
        setHealthScore(score);
    }, [recentAlerts]);

    // Live ping counter elapsed time: Naturally counts up every second in UI
    // and naturally resets to 0s/1s when the 3-second database syncs back to client.
    useEffect(() => {
        if (!sensor) return;

        const timer = setInterval(() => {
            const diffMs = Date.now() - new Date(sensor.lastHeartbeat).getTime();
            const sec = Math.max(0, Math.floor(diffMs / 1000));
            if (sec < 60) {
                setTimeSincePing(`${sec}s ago`);
            } else {
                setTimeSincePing(`${Math.floor(sec / 60)}m ago`);
            }
        }, 1000);

        return () => clearInterval(timer);
    }, [sensor]);

    if (!sensor) return <div className="p-8 text-center text-gray-400">Syncing node telemetry profile...</div>;

    return (
        <div className={styles.page}>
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

                    {/* Selector Dropdown */}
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
                        <div className={styles.kpiValue}>
                            {ingestionRate > 0 ? `${ingestionRate.toFixed(1)}/s` : 'Idle'}
                        </div>
                        <div className={styles.kpiLabel}>Ingestion Rate</div>
                    </div>
                </div>

                {/* 2. Events Count Today */}
                <div className={styles.kpiCard}>
                    <div className={styles.kpiIcon}><Layers size={20} /></div>
                    <div className={styles.kpiContent}>
                        <div className={styles.kpiValue}>
                            {eventsTodayCount > 999 ? `${(eventsTodayCount / 1000).toFixed(1)}k` : eventsTodayCount}
                        </div>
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
                {/* Left Side: Metadata Specifications */}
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

                {/* Right Side: Security Insights Deck (Replacing hyper-active Terminal/Charts) */}
                <div className={styles.telemetryDeck}>
                    {/* Visual Segment 1: Ingest Activity Load Profile */}
                    <div className={styles.monitoringCard}>
                        <div className={styles.cardTitle} style={{ marginBottom: '1.25rem' }}>
                            <Activity size={14} /> Ingest Load Activity Profile
                        </div>
                        
                        <div style={{ display: 'flex', alignItems: 'center', gap: '2rem', padding: '1rem 0' }}>
                            <div style={{ flex: 1 }}>
                                <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                                    Current Channel Capacity Load:
                                </div>
                                <div style={{ height: '8px', background: 'var(--bg-tertiary)', borderRadius: '4px', overflow: 'hidden' }}>
                                    <div style={{ 
                                        height: '100%', 
                                        width: `${Math.min(100, (ingestionRate / 20) * 100)}%`, 
                                        background: ingestionRate > 15 ? 'var(--status-critical)' : ingestionRate > 5 ? 'var(--status-warning)' : 'var(--color-teal)',
                                        transition: 'width 1s ease-in-out'
                                    }} />
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.5rem', fontSize: '11px', color: 'var(--text-tertiary)' }}>
                                    <span>0/s (Idle)</span>
                                    <span>10/s (Medium Load)</span>
                                    <span>20+/s (Peak Load)</span>
                                </div>
                            </div>
                            <div style={{ padding: '1rem', background: 'var(--bg-tertiary)', borderRadius: '8px', display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: '150px' }}>
                                <ShieldCheck size={28} style={{ color: ingestionRate > 15 ? 'var(--status-warning)' : 'var(--status-success)', marginBottom: '0.25rem' }} />
                                <span style={{ fontSize: '11px', textTransform: 'uppercase', fontWeight: 600, color: 'var(--text-secondary)' }}>Status Profile</span>
                                <span style={{ fontSize: '13px', fontWeight: 600, color: ingestionRate > 15 ? 'var(--status-warning)' : 'var(--status-success)' }}>
                                    {ingestionRate > 15 ? 'HIGH BANDWIDTH' : ingestionRate > 0 ? 'OPTIMAL FLOW' : 'LISTENING'}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Visual Segment 2: Statically Updated Incident Alert Feed */}
                    <div className={styles.monitoringCard}>
                        <div className={styles.cardTitle} style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><ShieldAlert size={14} /> Recent Node Security Events</span>
                            <span style={{ fontSize: '11px', color: 'var(--text-tertiary)', textTransform: 'none' }}>Refreshed every 3s</span>
                        </div>

                        {recentAlerts.length === 0 ? (
                            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-tertiary)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                                <CheckCircle size={32} style={{ color: 'var(--status-success)' }} />
                                <span style={{ fontSize: '13px' }}>No active security alerts reported for this node.</span>
                            </div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                {recentAlerts.map((alert) => (
                                    <div 
                                        key={alert.id} 
                                        onClick={() => setSelectedAlert(alert)}
                                        className={styles.alertItemHover}
                                        style={{ 
                                            display: 'flex', 
                                            justifyContent: 'space-between', 
                                            alignItems: 'center', 
                                            padding: '0.875rem 1rem', 
                                            background: 'var(--bg-tertiary)', 
                                            borderRadius: 'var(--radius-md)', 
                                            borderLeft: `3px solid var(--status-${alert.severity})`,
                                            cursor: 'pointer'
                                        }}
                                    >
                                        <div>
                                            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{alert.ruleName}</div>
                                            <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', marginTop: '2px' }}>
                                                Detected {new Date(alert.timestamp).toLocaleTimeString()}
                                            </div>
                                        </div>
                                        <Badge variant={alert.severity}>{alert.severity}</Badge>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Visual Segment 3: Statically Updated Ingest Logs Feed */}
                    <div className={styles.monitoringCard}>
                        <div className={styles.cardTitle} style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><ListFilter size={14} /> Recent Ingested Logs Feed</span>
                            <span style={{ fontSize: '11px', color: 'var(--text-tertiary)', textTransform: 'none' }}>Last 5 entries</span>
                        </div>

                        {recentTelemetry.length === 0 ? (
                            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-tertiary)' }}>
                                <span style={{ fontSize: '13px' }}>Waiting for incoming log telemetry data...</span>
                            </div>
                        ) : (
                            <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                                    <thead>
                                        <tr style={{ borderBottom: '1px solid var(--border-primary)', color: 'var(--text-tertiary)', textAlign: 'left' }}>
                                            <th style={{ padding: '0.5rem', fontWeight: 500 }}>Timestamp</th>
                                            <th style={{ padding: '0.5rem', fontWeight: 500 }}>Event Category</th>
                                            <th style={{ padding: '0.5rem', fontWeight: 500 }}>Payload Signature</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentTelemetry.map((item) => (
                                            <tr key={item.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                                                <td style={{ padding: '0.625rem 0.5rem', color: 'var(--text-tertiary)', fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
                                                    {new Date(item.createdAt).toLocaleTimeString()}
                                                </td>
                                                <td style={{ padding: '0.625rem 0.5rem', fontWeight: 600 }}>
                                                    <span style={{ background: 'var(--bg-tertiary)', padding: '2px 6px', borderRadius: '4px', fontSize: '11px', textTransform: 'uppercase' }}>
                                                        {item.eventType}
                                                    </span>
                                                </td>
                                                <td style={{ padding: '0.625rem 0.5rem', fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                    {JSON.stringify(item.payload)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            </section>

            <AlertModal
                alert={selectedAlert}
                isOpen={!!selectedAlert}
                onClose={() => setSelectedAlert(null)}
                onAcknowledge={selectedAlert ? (e) => handleAcknowledge(selectedAlert, e) : undefined}
                onDismiss={selectedAlert ? (e) => handleDismiss(selectedAlert, e) : undefined}
                actionLoading={actionLoading}
            />
        </div>
    );
}
