'use client';

import React, { useState, useEffect, use, useRef, useMemo } from 'react';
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
    Eye,
    Fingerprint,
    Globe,
    Sliders,
    Lock,
    Unlock,
    ShieldX,
    RefreshCw,
    Search,
    ChevronLeft,
    ChevronRight,
    Copy,
    Check
} from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, AreaChart, Area } from 'recharts';
import Badge from '@/components/ui/Badge';
import AlertModal from '@/components/ui/AlertModal';
import { sensorsService, alertsService, telemetryService } from '@/lib/api-services';
import styles from './sensor-detail.module.css';

const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
        return (
            <div className={styles.customTooltip}>
                <div className={styles.customTooltipTitle}>{payload[0].name}</div>
                <div className={styles.customTooltipValue}>{payload[0].value} events</div>
            </div>
        );
    }
    return null;
};

const ENDPOINT_PROFILES = [
    { value: 'standard',              label: 'Standard', desc: 'Default — general purpose endpoint' },
    { value: 'developer_workstation', label: 'Developer Workstation', desc: 'IDE, Git, Node.js, build tools — thresholds raised ×1.5' },
    { value: 'server',               label: 'Server', desc: 'Production server — thresholds tightened ×0.85' },
    { value: 'domain_controller',    label: 'Domain Controller', desc: 'AD/DNS/Kerberos — maximum sensitivity ×0.75' },
    { value: 'jump_host',            label: 'Jump Host / Bastion', desc: 'Admin box — PSExec/WinRM expected, thresholds ×1.3' },
    { value: 'iot_device',           label: 'IoT / Embedded', desc: 'No host events expected — host ML suppressed entirely' },
    { value: 'kiosk',               label: 'Kiosk / POS Terminal', desc: 'Locked-down device — thresholds raised ×1.8' },
];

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
    const [commandFeedback, setCommandFeedback] = useState<{ text: string, type: 'success' | 'error' } | null>(null);

    // Profile Dropdown states
    const [isProfileSaving, setIsProfileSaving] = useState(false);
    const [profileFeedback, setProfileFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

    const handleProfileChange = async (newProfile: string) => {
        setIsProfileSaving(true);
        setProfileFeedback(null);
        const originalProfile = sensor?.endpointProfile || 'standard';
        
        // Optimistic update
        setSensor((prev: any) => prev ? { ...prev, endpointProfile: newProfile } : null);
        
        try {
            await sensorsService.patchSensor(sensorId, { endpointProfile: newProfile });
            setProfileFeedback({ text: 'ML sensitivity profile updated successfully!', type: 'success' });
            setTimeout(() => setProfileFeedback(null), 3000);
        } catch (error: any) {
            console.error('Failed to update sensor profile:', error);
            // Revert state
            setSensor((prev: any) => prev ? { ...prev, endpointProfile: originalProfile } : null);
            setProfileFeedback({ text: `Failed to update profile: ${error.message || error}`, type: 'error' });
            setTimeout(() => setProfileFeedback(null), 4000);
        } finally {
            setIsProfileSaving(false);
        }
    };

    // Logs explorer states
    const [logsSearchQuery, setLogsSearchQuery] = useState('');
    const [logsCategoryFilter, setLogsCategoryFilter] = useState('all');
    const [logsCurrentPage, setLogsCurrentPage] = useState(1);

    // Ingestion rate history for sparkline (rolling 6 values)
    const [ingestionHistory, setIngestionHistory] = useState<{ time: string, rate: number }[]>([
        { time: '-15s', rate: 0 },
        { time: '-12s', rate: 0 },
        { time: '-9s', rate: 0 },
        { time: '-6s', rate: 0 },
        { time: '-3s', rate: 0 },
        { time: 'now', rate: 0 }
    ]);

    // Accordion log expander states
    const [expandedLogId, setExpandedLogId] = useState<number | string | null>(null);
    const [copiedLogId, setCopiedLogId] = useState<number | string | null>(null);

    const handleTriggerCommand = async (command: string, params?: any) => {
        if (actionLoading) return;
        setActionLoading(command);
        try {
            await sensorsService.sendCommand(sensorId, command, params);
            setCommandFeedback({ text: `Command '${command}' triggered successfully.`, type: 'success' });
            setTimeout(() => setCommandFeedback(null), 3000);
        } catch (error: any) {
            console.error(`Failed to trigger command ${command}:`, error);
            setCommandFeedback({ text: `Failed to trigger command: ${error.message || error}`, type: 'error' });
            setTimeout(() => setCommandFeedback(null), 4000);
        } finally {
            setActionLoading(null);
        }
    };

    const handleToggleCollector = async (name: string, active: boolean) => {
        const command = active ? 'pause_collector' : 'resume_collector';
        const label = active ? 'disable' : 'enable';
        if (actionLoading) return;
        setActionLoading(name);
        try {
            await sensorsService.sendCommand(sensorId, command, { collector: name });
            setCommandFeedback({ text: `Request to ${label} ${name} collector sent.`, type: 'success' });
            setTimeout(() => setCommandFeedback(null), 3000);
        } catch (error: any) {
            console.error(`Failed to toggle collector ${name}:`, error);
            setCommandFeedback({ text: `Failed: ${error.message || error}`, type: 'error' });
            setTimeout(() => setCommandFeedback(null), 4000);
        } finally {
            setActionLoading(null);
        }
    };


    // Acknowledge a single alert
    const handleAcknowledge = async (alert: any, e?: React.MouseEvent) => {
        e?.stopPropagation();
        if (actionLoading || alert.status === 'acknowledged') return;
        setActionLoading(alert.id);
        try {
            await alertsService.updateAlertStatus(alert.id, 'acknowledged');
            setRecentAlerts((prev: any[]) =>
                prev.map(a => a.id === alert.id ? { ...a, status: 'acknowledged' as const } : a)
            );
            if (selectedAlert?.id === alert.id) {
                setSelectedAlert((prev: any) => prev ? { ...prev, status: 'acknowledged' as const } : null);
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
            setRecentAlerts((prev: any[]) =>
                prev.map(a => a.id === alert.id ? { ...a, status: 'dismissed' as const } : a)
            );
            if (selectedAlert?.id === alert.id) {
                setSelectedAlert((prev: any) => prev ? { ...prev, status: 'dismissed' as const } : null);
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
                // Fetch latest state from backend database (Telemetry up to 50 logs)
                const [latestSensor, allData, alertsData, telemetryData] = await Promise.all([
                    sensorsService.getSensorById(sensorId),
                    sensorsService.getSensors(),
                    alertsService.getAlerts({ sensorId, pageSize: 5 }),
                    telemetryService.getTelemetryEvents({ sensorId: +sensorId, limit: 50 })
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

    // Rolling ingestion history update hook
    useEffect(() => {
        setIngestionHistory(prev => {
            const nextHistory = [
                ...prev.slice(1), 
                { 
                    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }), 
                    rate: parseFloat(ingestionRate.toFixed(1)) 
                }
            ];
            return nextHistory;
        });
    }, [ingestionRate]);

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

    // Event types dynamically derived from loaded telemetry
    const telemetryEventTypes = useMemo(() => {
        const types = new Set<string>();
        recentTelemetry.forEach(item => {
            if (item.eventType) types.add(item.eventType);
        });
        return Array.from(types);
    }, [recentTelemetry]);

    // Client-side telemetry filtering
    const filteredTelemetry = useMemo(() => {
        return recentTelemetry.filter(item => {
            const matchesCategory = logsCategoryFilter === 'all' || item.eventType === logsCategoryFilter;
            const q = logsSearchQuery.toLowerCase();
            const payloadStr = item.payload ? JSON.stringify(item.payload).toLowerCase() : '';
            const typeStr = item.eventType ? item.eventType.toLowerCase() : '';
            const matchesSearch = !q || payloadStr.includes(q) || typeStr.includes(q);
            return matchesCategory && matchesSearch;
        });
    }, [recentTelemetry, logsCategoryFilter, logsSearchQuery]);

    // Paginate telemetry logs (10 per page)
    const logsItemsPerPage = 10;
    const logsTotalPages = Math.ceil(filteredTelemetry.length / logsItemsPerPage) || 1;
    const paginatedTelemetry = useMemo(() => {
        const start = (logsCurrentPage - 1) * logsItemsPerPage;
        return filteredTelemetry.slice(start, start + logsItemsPerPage);
    }, [filteredTelemetry, logsCurrentPage]);

    // Donut chart category distribution
    const telemetryBreakdown = useMemo(() => {
        const counts: { [key: string]: number } = {};
        recentTelemetry.forEach(item => {
            const type = item.eventType || 'unknown';
            counts[type] = (counts[type] || 0) + 1;
        });
        const colors = ['#67C090', '#215B63', '#AAFFC7', '#124170', '#8BE2B2', '#4E9CA6'];
        return Object.entries(counts).map(([name, value], index) => ({
            name: name.toUpperCase().replace('_', ' '),
            value,
            color: colors[index % colors.length]
        }));
    }, [recentTelemetry]);

    // Reset page index when search queries change
    useEffect(() => {
        setLogsCurrentPage(1);
    }, [logsSearchQuery, logsCategoryFilter]);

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
                        <h1 className={styles.title} style={{ color: sensor.settings?.isolated ? 'var(--status-critical)' : 'var(--color-teal)' }}>
                            {sensor.settings?.isolated ? <Lock size={28} style={{ color: 'var(--status-critical)' }} /> : (sensor.type === 'host' ? <Server size={28} /> : <Wifi size={28} />)}
                            {sensor.hostname}
                        </h1>
                        <div className={styles.subtitle}>
                            <span>Platform: <strong>{sensor.os || 'Linux'}</strong></span>
                            <span>•</span>
                            <span>IP Address: <strong>{sensor.ipAddress || '—'}</strong></span>
                            <span>•</span>
                            <span>Agent Version: <strong>{sensor.agentVersion || '—'}</strong></span>
                            {sensor.updateAvailable && (
                                <button
                                    onClick={async () => {
                                        if (actionLoading) return;
                                        setActionLoading('update');
                                        try {
                                            await sensorsService.triggerUpdate(sensor.id);
                                            setCommandFeedback({ text: 'OTA Update triggered successfully.', type: 'success' });
                                            setTimeout(() => setCommandFeedback(null), 3000);
                                        } catch (error: any) {
                                            setCommandFeedback({ text: `Update trigger failed: ${error.message || error}`, type: 'error' });
                                            setTimeout(() => setCommandFeedback(null), 4000);
                                        } finally {
                                            setActionLoading(null);
                                        }
                                    }}
                                    disabled={actionLoading === 'update'}
                                    className={styles.upgradeBtn}
                                    title={`Update to latest v${sensor.latestVersion || ''}`}
                                >
                                    <RefreshCw size={10} style={{ animation: actionLoading === 'update' ? 'spin 1s linear infinite' : 'none' }} />
                                    UPGRADE TO v{sensor.latestVersion || 'LATEST'}
                                </button>
                            )}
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

            {sensor.settings?.isolated && (
                <div className={styles.isolationBanner}>
                    <ShieldAlert size={20} />
                    <span>CRITICAL EDR RESPONSE ACTIVE: THIS HOST IS CURRENTLY ISOLATED FROM THE NETWORK. ALL INBOUND AND OUTBOUND CONNECTIONS ARE BLOCKED EXCEPT FOR VETRAGUARD ENDPOINT TELEMETRY.</span>
                </div>
            )}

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
                {/* Left Side: Metadata Specifications & Health */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                    <div className={styles.detailsCard}>
                        <div className={styles.cardTitle}>
                            <Cpu size={14} /> Node Specifications
                        </div>
                        <div className={styles.friendlySpecsBox}>
                            <div className={styles.friendlyRow}>
                                <span className={styles.friendlyLabel}>
                                    <Fingerprint size={14} /> Device ID
                                </span>
                                <span className={`${styles.friendlyValue} ${styles.mono}`}>{sensor.id}</span>
                            </div>
                            <div className={styles.friendlyRow}>
                                <span className={styles.friendlyLabel}>
                                    <Server size={14} /> Operating System
                                </span>
                                <span className={styles.friendlyValue}>{sensor.os || 'Windows/Linux'}</span>
                            </div>
                            <div className={styles.friendlyRow}>
                                <span className={styles.friendlyLabel}>
                                    <Globe size={14} /> IP Address
                                </span>
                                <span className={`${styles.friendlyValue} ${styles.mono}`}>{sensor.ipAddress || '—'}</span>
                            </div>
                            <div className={styles.friendlyRow}>
                                <span className={styles.friendlyLabel}>
                                    <Wifi size={14} /> Sensor Type
                                </span>
                                <span className={styles.friendlyValue}>
                                    {sensor.type === 'pulse-agent' ? 'Pulse Security Agent' : sensor.type === 'host' ? 'Host Monitor' : 'Network Monitor'}
                                </span>
                            </div>
                            <div className={styles.friendlyRow}>
                                <span className={styles.friendlyLabel}>
                                    <Activity size={14} /> Connection Status
                                </span>
                                {sensor.settings?.isolated ? (
                                    <span className={`${styles.statusPill} ${styles.isolated}`}>
                                        <span className={styles.statusDot} />
                                        Isolated
                                    </span>
                                ) : (
                                    <span className={`${styles.statusPill} ${styles[sensor.status]}`}>
                                        <span className={styles.statusDot} />
                                        {sensor.status === 'online' ? 'Connected' : sensor.status === 'offline' ? 'Disconnected' : 'Degraded'}
                                    </span>
                                )}
                            </div>
                            <div className={styles.friendlyRow}>
                                <span className={styles.friendlyLabel}>
                                    <Layers size={14} /> Logs Received Today
                                </span>
                                <span className={styles.friendlyValue}>{eventsTodayCount.toLocaleString()}</span>
                            </div>
                            <div className={styles.friendlyRow}>
                                <span className={styles.friendlyLabel}>
                                    <Clock size={14} /> Last Seen
                                </span>
                                <span className={styles.friendlyValue}>{new Date(sensor.lastHeartbeat).toLocaleTimeString()}</span>
                            </div>
                        </div>
                    </div>

                    {/* ML Detection Profile Card */}
                    <div className={styles.detailsCard}>
                        <div className={styles.cardTitle}>
                            <Sliders size={14} /> ML Detection Profile
                        </div>
                        <div className={styles.friendlySpecsBox} style={{ gap: '1rem' }}>
                            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
                                Select the ML sensitivity and threshold profile for this sensor. Adjusting the profile dynamically changes threat detection thresholds.
                            </p>
                            
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.5rem' }}>
                                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                                    Sensitivity Profile
                                </label>
                                <select
                                    value={sensor?.endpointProfile || 'standard'}
                                    onChange={(e) => handleProfileChange(e.target.value)}
                                    disabled={isProfileSaving}
                                    style={{
                                        width: '100%',
                                        background: 'var(--bg-primary)',
                                        border: '1px solid var(--border-primary)',
                                        color: 'var(--text-primary)',
                                        borderRadius: 'var(--radius-sm)',
                                        padding: '0.625rem',
                                        fontSize: '13px',
                                        fontFamily: 'var(--font-sans)',
                                        outline: 'none',
                                        cursor: 'pointer'
                                    }}
                                >
                                    {ENDPOINT_PROFILES.map((p) => (
                                        <option key={p.value} value={p.value}>
                                            {p.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div style={{ background: 'var(--bg-tertiary)', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--border-secondary)', fontSize: '12px', color: 'var(--text-secondary)' }}>
                                <strong>Description: </strong>
                                {ENDPOINT_PROFILES.find(p => p.value === (sensor?.endpointProfile || 'standard'))?.desc}
                            </div>

                            {profileFeedback && (
                                <div style={{ 
                                    padding: '8px 12px', 
                                    borderRadius: '6px', 
                                    fontSize: '12px', 
                                    fontWeight: 600,
                                    background: profileFeedback.type === 'success' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                                    color: profileFeedback.type === 'success' ? 'var(--status-success)' : 'var(--status-critical)',
                                    border: profileFeedback.type === 'success' ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
                                    textAlign: 'center'
                                }}>
                                    {profileFeedback.text}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className={styles.detailsCard}>
                        <div className={styles.cardTitle}>
                            <Activity size={14} /> Agent Health Metrics
                        </div>
                        {sensor.metadata?.health_data ? (
                            <div className={styles.friendlySpecsBox} style={{ gap: '0.875rem' }}>
                                {/* CPU */}
                                <div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '0.375rem' }}>
                                        <span style={{ color: 'var(--text-secondary)' }}>CPU Usage</span>
                                        <strong style={{ color: 'var(--text-primary)' }}>
                                            {sensor.metadata.health_data.cpu_percent !== undefined ? `${sensor.metadata.health_data.cpu_percent.toFixed(1)}%` : '—'}
                                        </strong>
                                    </div>
                                    <div style={{ height: '6px', background: 'var(--bg-tertiary)', borderRadius: '3px', overflow: 'hidden' }}>
                                        <div style={{ 
                                            height: '100%', 
                                            width: `${Math.min(100, sensor.metadata.health_data.cpu_percent || 0)}%`, 
                                            background: (sensor.metadata.health_data.cpu_percent || 0) > 80 ? 'var(--status-critical)' : 'var(--color-teal)',
                                        }} />
                                    </div>
                                </div>

                                {/* Memory */}
                                <div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '0.375rem' }}>
                                        <span style={{ color: 'var(--text-secondary)' }}>Memory Usage</span>
                                        <strong style={{ color: 'var(--text-primary)' }}>
                                            {sensor.metadata.health_data.memory_mb !== undefined ? `${sensor.metadata.health_data.memory_mb.toFixed(1)} MB` : '—'}
                                        </strong>
                                    </div>
                                    <div style={{ height: '6px', background: 'var(--bg-tertiary)', borderRadius: '3px', overflow: 'hidden' }}>
                                        <div style={{ 
                                            height: '100%', 
                                            width: `${Math.min(100, ((sensor.metadata.health_data.memory_mb || 0) / 512) * 100)}%`, 
                                            background: 'var(--color-teal)',
                                        }} />
                                    </div>
                                </div>

                                <div className={styles.friendlyRow} style={{ marginTop: '0.5rem' }}>
                                    <span className={styles.friendlyLabel}>
                                        <ShieldCheck size={14} /> Watchdog Process
                                    </span>
                                    <span className={`${styles.statusPill} ${sensor.metadata.health_data.watchdog_alive ? styles.online : styles.offline}`}>
                                        <span className={styles.statusDot} />
                                        {sensor.metadata.health_data.watchdog_alive ? 'Secured' : 'Stopped'}
                                    </span>
                                </div>

                                <div className={styles.friendlyRow}>
                                    <span className={styles.friendlyLabel}>
                                        <Activity size={14} /> MQTT Reconnects
                                    </span>
                                    <span className={styles.friendlyValue}>{sensor.metadata.health_data.mqtt_reconnect_count ?? 0}</span>
                                </div>

                                <div className={styles.friendlyRow}>
                                    <span className={styles.friendlyLabel}>
                                        <Layers size={14} /> Last Batch Size
                                    </span>
                                    <span className={styles.friendlyValue}>{sensor.metadata.health_data.events_last_batch ?? 0} events</span>
                                </div>

                                <div className={styles.friendlyRow}>
                                    <span className={styles.friendlyLabel}>
                                        <Clock size={14} /> Threat Intel Sync
                                    </span>
                                    <span className={styles.friendlyValue} style={{ fontSize: '12px' }}>{sensor.metadata.health_data.threat_intel_last_sync ?? 'never'}</span>
                                </div>

                                <div className={styles.friendlyRow}>
                                    <span className={styles.friendlyLabel}>
                                        <CheckCircle size={14} /> Canary Files
                                    </span>
                                    <span className={styles.friendlyValue}>{sensor.metadata.health_data.deception_files_deployed ?? 0} deployed</span>
                                </div>

                                {/* Collector Grid */}
                                <div style={{ marginTop: '0.75rem', paddingTop: '1rem', borderTop: '1px solid var(--border-subtle)' }}>
                                    <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.75rem' }}>
                                        Collector Thread Status
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem 1rem' }}>
                                        {Object.entries(sensor.metadata.health_data.collectors || {}).map(([name, active]: [string, any]) => (
                                            <div key={name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px' }}>
                                                <span style={{ color: 'var(--text-secondary)', textTransform: 'capitalize' }}>
                                                    {name.replace('_', ' ')}
                                                </span>
                                                <span style={{ 
                                                    display: 'inline-flex', 
                                                    alignItems: 'center', 
                                                    gap: '4px',
                                                    fontWeight: 600,
                                                    color: active ? 'var(--status-success)' : 'var(--text-tertiary)'
                                                }}>
                                                    <span style={{ 
                                                        width: '6px', 
                                                        height: '6px', 
                                                        borderRadius: '50%', 
                                                        background: active ? 'var(--status-success)' : 'var(--text-tertiary)'
                                                    }} />
                                                    {active ? 'Active' : 'Off'}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div style={{ padding: '2rem 1.5rem', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '13px' }}>
                                Health diagnostics not active on this node type.
                            </div>
                        )}
                    </div>

                    {/* Agent Control Panel */}
                    <div className={styles.detailsCard}>
                        <div className={styles.cardTitle}>
                            <Sliders size={14} /> Agent Control Panel
                        </div>
                        <div className={styles.friendlySpecsBox} style={{ gap: '1rem' }}>
                            {commandFeedback && commandFeedback.type !== 'error' && (
                                <div style={{ 
                                    padding: '8px 12px', 
                                    borderRadius: '6px', 
                                    fontSize: '12px', 
                                    fontWeight: 600,
                                    background: 'rgba(16, 185, 129, 0.15)',
                                    color: 'var(--status-success)',
                                    border: '1px solid rgba(16, 185, 129, 0.3)',
                                    textAlign: 'center',
                                    transition: 'all 0.3s ease'
                                }}>
                                    {commandFeedback.text}
                                </div>
                            )}

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                <button 
                                    className={styles.controlActionBtn}
                                    onClick={() => handleTriggerCommand('flush_batch')}
                                    disabled={!!actionLoading}
                                >
                                    {actionLoading === 'flush_batch' ? 'Flushing...' : 'Flush Telemetry'}
                                </button>
                                <button 
                                    className={styles.controlActionBtn}
                                    onClick={() => handleTriggerCommand('run_posture_audit')}
                                    disabled={!!actionLoading}
                                >
                                    {actionLoading === 'run_posture_audit' ? 'Auditing...' : 'Run Posture Audit'}
                                </button>
                                <button 
                                    className={styles.controlActionBtn}
                                    onClick={() => handleTriggerCommand('sync_threat_intel')}
                                    disabled={!!actionLoading}
                                >
                                    {actionLoading === 'sync_threat_intel' ? 'Syncing...' : 'Sync Threat Intel'}
                                </button>
                            </div>

                            {/* Collector Toggles */}
                            {sensor.metadata?.health_data?.collectors && (
                                <div style={{ marginTop: '0.75rem', paddingTop: '1rem', borderTop: '1px solid var(--border-subtle)' }}>
                                    <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.75rem' }}>
                                        Toggle Collectors
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                        {Object.entries(sensor.metadata.health_data.collectors).map(([name, active]: [string, any]) => (
                                            <div key={name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px' }}>
                                                <span style={{ color: 'var(--text-secondary)', textTransform: 'capitalize' }}>
                                                    {name.replace('_', ' ')}
                                                </span>
                                                <button
                                                    onClick={() => handleToggleCollector(name, active)}
                                                    disabled={!!actionLoading}
                                                    style={{
                                                        background: active ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.05)',
                                                        color: active ? 'var(--status-success)' : 'var(--status-critical)',
                                                        border: `1px solid ${active ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.1)'}`,
                                                        borderRadius: '4px',
                                                        padding: '2px 8px',
                                                        fontSize: '11px',
                                                        fontWeight: 600,
                                                        cursor: 'pointer',
                                                        opacity: actionLoading === name ? 0.5 : 1,
                                                        transition: 'all 0.2s ease'
                                                    }}
                                                >
                                                    {actionLoading === name ? 'Sending...' : (active ? 'Pause' : 'Resume')}
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Active EDR Containment Panel (Danger Zone) */}
                    <div className={`${styles.detailsCard} ${styles.dangerZoneCard}`}>
                        <div className={`${styles.cardTitle} ${styles.dangerZoneTitle}`}>
                            <ShieldAlert size={14} /> EDR Containment Zone
                        </div>
                        <div className={styles.friendlySpecsBox} style={{ gap: '1rem', borderColor: 'rgba(239, 68, 68, 0.2)' }}>
                            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                                Active host isolation shuts off all network access except telemetry. Use during active triage.
                            </div>
                            
                            {commandFeedback && commandFeedback.type === 'error' && (
                                <div style={{ 
                                    padding: '8px 12px', 
                                    borderRadius: '6px', 
                                    fontSize: '12px', 
                                    fontWeight: 600,
                                    background: 'rgba(239, 68, 68, 0.1)',
                                    color: 'var(--status-critical)',
                                    border: '1px solid rgba(239, 68, 68, 0.2)',
                                    textAlign: 'center',
                                    transition: 'all 0.3s ease'
                                }}>
                                    {commandFeedback.text}
                                </div>
                            )}

                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                {sensor.settings?.isolated ? (
                                    <button 
                                        className={`${styles.controlActionBtn} ${styles.rejoinHostBtn}`}
                                        onClick={async () => {
                                            if (window.confirm("Are you sure you want to rejoin this host to the network?")) {
                                                await handleTriggerCommand('rejoin');
                                            }
                                        }}
                                        disabled={!!actionLoading}
                                    >
                                        {actionLoading === 'rejoin' ? 'Rejoining...' : 'Rejoin Network'}
                                    </button>
                                ) : (
                                    <button 
                                        className={`${styles.controlActionBtn} ${styles.isolateHostBtn}`}
                                        onClick={async () => {
                                            if (window.confirm("WARNING: Isolating this host will block all network traffic except management connectivity to VetraGuard. Proceed?")) {
                                                await handleTriggerCommand('isolate');
                                            }
                                        }}
                                        disabled={!!actionLoading}
                                    >
                                        {actionLoading === 'isolate' ? 'Isolating...' : 'Isolate Host'}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Right Side: Security Insights Deck (Replacing hyper-active Terminal/Charts) */}
                <div className={styles.telemetryDeck}>
                    {/* Visual Segment 1: Ingest Activity Load Profile */}
                    <div className={styles.monitoringCard}>
                        <div className={styles.cardTitle} style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <Activity size={14} /> Ingest Load Activity Profile (Real-Time)
                            </span>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                Current Ingress: <strong>{ingestionRate.toFixed(1)}/s</strong>
                            </span>
                        </div>
                        
                        <div style={{ display: 'flex', gap: '2rem', padding: '0.5rem 0', alignItems: 'center' }}>
                            <div style={{ flex: 1, height: '80px' }}>
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={ingestionHistory} margin={{ top: 5, right: 5, left: 5, bottom: 5 }}>
                                        <defs>
                                            <linearGradient id="ingestGradient" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#67C090" stopOpacity={0.4}/>
                                                <stop offset="95%" stopColor="#67C090" stopOpacity={0}/>
                                            </linearGradient>
                                        </defs>
                                        <Area 
                                            type="monotone" 
                                            dataKey="rate" 
                                            stroke="#67C090" 
                                            strokeWidth={2}
                                            fillOpacity={1} 
                                            fill="url(#ingestGradient)" 
                                        />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                            <div style={{ 
                                padding: '0.875rem 1rem', 
                                background: 'var(--bg-tertiary)', 
                                border: '1px solid var(--border-secondary)',
                                borderRadius: '8px', 
                                display: 'flex', 
                                flexDirection: 'column', 
                                alignItems: 'center', 
                                minWidth: '140px',
                                gap: '2px'
                            }}>
                                <span style={{ fontSize: '10px', textTransform: 'uppercase', fontWeight: 700, color: 'var(--text-muted)' }}>Status Profile</span>
                                <span style={{ 
                                    fontSize: '12px', 
                                    fontWeight: 700, 
                                    color: ingestionRate > 15 ? 'var(--status-critical)' : ingestionRate > 5 ? 'var(--status-warning)' : 'var(--status-success)',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '6px'
                                }}>
                                    <span style={{ 
                                        width: '6px', 
                                        height: '6px', 
                                        borderRadius: '50%', 
                                        background: ingestionRate > 15 ? 'var(--status-critical)' : ingestionRate > 5 ? 'var(--status-warning)' : 'var(--status-success)'
                                    }} />
                                    {ingestionRate > 15 ? 'PEAK BANDWIDTH' : ingestionRate > 0 ? 'OPTIMAL FLOW' : 'LISTENING'}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Visual Segment 1.5: Telemetry Event Type Distribution */}
                    {recentTelemetry.length > 0 && (
                        <div className={styles.monitoringCard}>
                            <div className={styles.cardTitle} style={{ marginBottom: '1.25rem' }}>
                                <Activity size={14} /> Telemetry Ingestion Profile
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '2rem', padding: '0.5rem 0' }}>
                                <div style={{ width: '120px', height: '120px', flexShrink: 0 }}>
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie
                                                data={telemetryBreakdown}
                                                innerRadius={38}
                                                outerRadius={52}
                                                paddingAngle={4}
                                                dataKey="value"
                                            >
                                                {telemetryBreakdown.map((entry, index) => (
                                                    <Cell key={`cell-${index}`} fill={entry.color} />
                                                ))}
                                            </Pie>
                                            <text x="50%" y="46%" textAnchor="middle" dominantBaseline="middle" className={styles.donutTotalNum}>
                                                {recentTelemetry.length}
                                            </text>
                                            <text x="50%" y="62%" textAnchor="middle" dominantBaseline="middle" className={styles.donutTotalLabel}>
                                                Total Logs
                                            </text>
                                            <RechartsTooltip content={<CustomTooltip />} />
                                        </PieChart>
                                    </ResponsiveContainer>
                                </div>
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                                        Event Category Breakdown:
                                    </div>
                                    <div className={styles.chartLegendGrid}>
                                        {telemetryBreakdown.map((item, index) => (
                                            <div key={index} className={styles.chartLegendLabel}>
                                                <div className={styles.chartLegendDot} style={{ background: item.color }} />
                                                <span style={{ fontSize: '11px', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                                                    {item.name}: <strong>{item.value}</strong>
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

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

                    {/* Visual Segment 3: Forensic Telemetry Explorer */}
                    <div className={styles.monitoringCard}>
                        <div className={styles.cardTitle} style={{ marginBottom: '1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><ListFilter size={14} /> Forensic Telemetry Explorer</span>
                            <span style={{ fontSize: '11px', color: 'var(--text-tertiary)', textTransform: 'none' }}>Showing up to 50 cached logs</span>
                        </div>

                        {/* Search & Filters */}
                        <div className={styles.logFilterBar}>
                            <div className={styles.logSearchWrapper}>
                                <Search className={styles.logSearchIcon} size={15} />
                                <input
                                    type="text"
                                    placeholder="Search payload (e.g. command line, process name)..."
                                    className={styles.logSearchInput}
                                    value={logsSearchQuery}
                                    onChange={(e) => setLogsSearchQuery(e.target.value)}
                                />
                            </div>

                            <select
                                className={styles.logFilterSelect}
                                value={logsCategoryFilter}
                                onChange={(e) => setLogsCategoryFilter(e.target.value)}
                            >
                                <option value="all">All Event Categories</option>
                                {telemetryEventTypes.map(type => (
                                    <option key={type} value={type}>
                                        {type.toUpperCase().replace('_', ' ')}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {paginatedTelemetry.length === 0 ? (
                            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-tertiary)' }}>
                                <span style={{ fontSize: '13px' }}>No telemetry logs match your search filters.</span>
                            </div>
                        ) : (
                            <>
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
                                            {paginatedTelemetry.map((item) => {
                                                const isExpanded = expandedLogId === item.id;
                                                return (
                                                    <React.Fragment key={item.id}>
                                                        <tr 
                                                            onClick={() => setExpandedLogId(isExpanded ? null : item.id)}
                                                            className={styles.logTableRow}
                                                            style={{ borderBottom: isExpanded ? 'none' : '1px solid var(--border-subtle)' }}
                                                        >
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
                                                        {isExpanded && (
                                                            <tr className={styles.logExpandedRow}>
                                                                <td colSpan={3} style={{ padding: '0 0.5rem 1rem 0.5rem' }}>
                                                                    <div className={styles.expandedLogContent}>
                                                                        <div className={styles.expandedLogHeader}>
                                                                            <span className={styles.expandedLogTitle}>Payload Inspector</span>
                                                                            <button 
                                                                                onClick={async (e) => {
                                                                                    e.stopPropagation();
                                                                                    try {
                                                                                        await navigator.clipboard.writeText(JSON.stringify(item.payload, null, 2));
                                                                                        setCopiedLogId(item.id);
                                                                                        setTimeout(() => setCopiedLogId(null), 2000);
                                                                                    } catch (err) {
                                                                                        console.error('Failed to copy payload:', err);
                                                                                    }
                                                                                }}
                                                                                className={styles.copyBtn}
                                                                            >
                                                                                {copiedLogId === item.id ? (
                                                                                    <>
                                                                                        <Check size={12} /> Copied!
                                                                                    </>
                                                                                ) : (
                                                                                    <>
                                                                                        <Copy size={12} /> Copy JSON
                                                                                    </>
                                                                                )}
                                                                            </button>
                                                                        </div>
                                                                        <pre className={styles.jsonBlock}>
                                                                            {Object.entries(item.payload || {}).map(([key, val]) => (
                                                                                <div key={key} className={styles.jsonLine}>
                                                                                    <span className={styles.jsonKey}>"{key}"</span>:{" "}
                                                                                    <span className={typeof val === 'number' || typeof val === 'boolean' ? styles.jsonNumberVal : styles.jsonStringVal}>
                                                                                        {JSON.stringify(val)}
                                                                                    </span>
                                                                                </div>
                                                                            ))}
                                                                        </pre>
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        )}
                                                    </React.Fragment>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>

                                {/* Pagination */}
                                {logsTotalPages > 1 && (
                                    <div className={styles.logPagination}>
                                        <span className={styles.logPageInfo}>
                                            Page {logsCurrentPage} of {logsTotalPages} ({filteredTelemetry.length} entries filtered)
                                        </span>
                                        <div className={styles.logPageControls}>
                                            <button
                                                className={styles.logPageBtn}
                                                onClick={() => setLogsCurrentPage(p => Math.max(1, p - 1))}
                                                disabled={logsCurrentPage === 1}
                                            >
                                                <ChevronLeft size={16} />
                                            </button>
                                            <button
                                                className={styles.logPageBtn}
                                                onClick={() => setLogsCurrentPage(p => Math.min(logsTotalPages, p + 1))}
                                                disabled={logsCurrentPage === logsTotalPages}
                                            >
                                                <ChevronRight size={16} />
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>
            </section>

            <AlertModal
                alert={selectedAlert}
                isOpen={!!selectedAlert}
                onClose={() => setSelectedAlert(null)}
                onAcknowledge={selectedAlert ? (alert) => handleAcknowledge(alert) : undefined}
                onDismiss={selectedAlert ? (alert) => handleDismiss(alert) : undefined}
                actionLoading={actionLoading}
            />
        </div>
    );
}
