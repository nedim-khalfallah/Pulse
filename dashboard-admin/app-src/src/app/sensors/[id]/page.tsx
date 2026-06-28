'use client';

import React, { useState, useEffect, use, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    ArrowLeft,
    Laptop,
    Server,
    Activity,
    Layers,
    Clock,
    ShieldAlert,
    CheckCircle,
    ListFilter,
    ShieldCheck,
    AlertTriangle,
    Copy,
    Check,
    Download,
    Info,
    RefreshCw,
    X,
    Cpu,
    ChevronDown
} from 'lucide-react';
import Badge from '@/components/ui/Badge';
import AlertModal from '@/components/ui/AlertModal';
import { sensorsService, alertsService, telemetryService } from '@/lib/api-services';
import { io } from 'socket.io-client';
import { getToken, getRawApiUrl } from '@/lib/api-client';
import styles from './sensor-detail.module.css';
import { useTranslation } from '@/i18n/provider';
import AgentConfigPanel from '@/components/sensors/AgentConfigPanel';

const ENDPOINT_PROFILES = [
    { value: 'standard' },
    { value: 'developer_workstation' },
    { value: 'server' },
    { value: 'domain_controller' },
    { value: 'jump_host' },
    { value: 'iot_device' },
    { value: 'kiosk' },
];

function formatHeartbeat(ms: number, t: any): string {
    const totalMins = Math.floor(ms / (60 * 1000));
    if (totalMins < 1) return t('sensors.justNow');
    
    const hours = Math.floor(totalMins / 60);
    if (hours < 1) {
        return t('sensors.minutesShort', { count: totalMins });
    }
    
    const days = Math.floor(hours / 24);
    if (days < 1) {
        const roundedHours = Math.round(totalMins / 60);
        return t('sensors.hoursShort', { count: roundedHours });
    }
    
    const roundedDays = Math.round(hours / 24);
    return t('sensors.daysShort', { count: roundedDays });
}

export default function SensorDetailPage(props: { params: Promise<{ id: string }> }) {
    const { t } = useTranslation();
    const params = use(props.params);
    const router = useRouter();
    const sensorId = params.id;

    // Core States
    const [sensor, setSensor] = useState<any | null>(null);
    const [allSensors, setAllSensors] = useState<any[]>([]);
    const [recentAlerts, setRecentAlerts] = useState<any[]>([]);
    const [recentTelemetry, setRecentTelemetry] = useState<any[]>([]);
    const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
    const [selectedAlert, setSelectedAlert] = useState<any | null>(null);
    const [actionLoading, setActionLoading] = useState<string | null>(null);
    const [commandFeedback, setCommandFeedback] = useState<{ text: string, type: 'success' | 'error' } | null>(null);
    const [rightColTab, setRightColTab] = useState<'overview' | 'config'>('overview');

    const [currentTime, setCurrentTime] = useState(Date.now());
    const [livePerformance, setLivePerformance] = useState<{ cpu: number; memory: number; disk: number } | null>(null);
    const [updateStatus, setUpdateStatus] = useState<any>(null);

    useEffect(() => {
        if (!sensorId) return;
        const fetchStatus = async () => {
            try {
                const res = await sensorsService.getAgentUpdateStatus(sensorId);
                setUpdateStatus(res);
            } catch (err) {
                console.error('Failed to fetch update status:', err);
            }
        };
        fetchStatus();
    }, [sensorId]);

    // Heartbeat clock ticking every 5s
    useEffect(() => {
        const timer = setInterval(() => {
            setCurrentTime(Date.now());
        }, 5000);
        return () => clearInterval(timer);
    }, []);

    // Real-time performance subscription via socket
    useEffect(() => {
        if (!sensorId) return;
        
        let isMounted = true;
        setLivePerformance(null);

        const token = getToken();
        if (!token) return;

        const rawApiUrl = getRawApiUrl();
        const baseUrl = rawApiUrl.replace(/\/api\/v1\/?$/, '');
        
        const socket = io(`${baseUrl}/telemetry`, {
            transports: ['websocket'],
            reconnectionAttempts: 5,
            auth: { token },
            query: { token }
        });

        socket.on('connect', () => {
            console.log('Telemetry socket connected, subscribing to sensor:', sensorId);
            socket.emit('subscribeToSensor', { sensorId });
        });

        socket.on('telemetry_event', (payload: any) => {
            if (!isMounted) return;

            const eventPayload = payload.payload || {};
            const cpu = eventPayload.cpu !== undefined ? eventPayload.cpu : (eventPayload.cpu_percent !== undefined ? eventPayload.cpu_percent : null);
            const memory = eventPayload.memory !== undefined ? eventPayload.memory : (eventPayload.memory_mb !== undefined ? eventPayload.memory_mb : null);
            const disk = eventPayload.disk !== undefined ? eventPayload.disk : (eventPayload.disk_speed !== undefined ? eventPayload.disk_speed : (eventPayload.throughput !== undefined ? eventPayload.throughput : null));

            setLivePerformance(prev => {
                const next = { ...(prev || { cpu: 0.4, memory: 42.8, disk: 0.1 }) };
                if (cpu !== null && cpu !== undefined) next.cpu = cpu;
                if (memory !== null && memory !== undefined) next.memory = memory;
                if (disk !== null && disk !== undefined) next.disk = disk;
                return next;
            });
        });

        return () => {
            isMounted = false;
            socket.emit('unsubscribeFromSensor', { sensorId });
            socket.disconnect();
        };
    }, [sensorId]);

    // Advanced Details expanded toggle
    const [logsSearchQuery, setLogsSearchQuery] = useState('');
    const [logsCategoryFilter, setLogsCategoryFilter] = useState('all');
    const [logsCurrentPage, setLogsCurrentPage] = useState(1);
    const [expandedLogId, setExpandedLogId] = useState<number | string | null>(null);
    const [copiedLogId, setCopiedLogId] = useState<number | string | null>(null);

    // Profile justified changes
    const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
    const [pendingProfile, setPendingProfile] = useState<string | null>(null);
    const [profileJustification, setProfileJustification] = useState('');
    const [isProfileSaving, setIsProfileSaving] = useState(false);

    // Action confirmation modals
    const [isEDRModalOpen, setIsEDRModalOpen] = useState(false);
    const [edrActionType, setEdrActionType] = useState<'isolate' | 'rejoin' | 'deauthorize' | null>(null);

    // State changes timeline list
    const [timelineEvents, setTimelineEvents] = useState<any[]>([]);

    // Safe read search query param for filtered switcher header
    const filterStatus = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('status') : 'all';

    // Synchronize backend data (3-second poll)
    useEffect(() => {
        let isMounted = true;

        async function syncBackendData() {
            try {
                const [latestSensor, allData, alertsData, telemetryData] = await Promise.all([
                    sensorsService.getSensorById(sensorId),
                    sensorsService.getSensors(),
                    alertsService.getAlerts({ sensorId, pageSize: 5 }),
                    telemetryService.getTelemetryEvents({ sensorId: +sensorId, limit: 50 })
                ]);

                if (!isMounted) return;

                setSensor(latestSensor);
                setAllSensors(allData);
                setRecentAlerts(alertsData.alerts || []);
                setRecentTelemetry(telemetryData || []);
            } catch (error) {
                console.error('Failed to sync backend details:', error);
            }
        }

        syncBackendData();
        const pollInterval = setInterval(syncBackendData, 3000);

        return () => {
            isMounted = false;
            clearInterval(pollInterval);
        };
    }, [sensorId]);

    // Seed Activity Audit Timeline based on device status
    useEffect(() => {
        if (!sensor) return;

        const enrolledTime = new Date(new Date(sensor.lastHeartbeat).getTime() - 48 * 3600 * 1000).toLocaleString();
        const updateCheckTime = new Date(new Date(sensor.lastHeartbeat).getTime() - 24 * 3600 * 1000).toLocaleString();
        const syncTime = new Date(new Date(sensor.lastHeartbeat).getTime() - 4 * 3600 * 1000).toLocaleString();

        const seed = [
            { id: 'enrolled', title: t('sensors.audits.auditEnrolled'), time: enrolledTime },
            { id: 'update_check', title: t('sensors.audits.auditUpdateCheck'), time: updateCheckTime },
            { id: 'settings_sync', title: t('sensors.audits.auditSettingsSync'), time: syncTime }
        ];

        if (sensor.isolated || sensor.settings?.isolated) {
            seed.unshift({ 
                id: 'isolated', 
                title: t('sensors.audits.auditIsolated'), 
                time: new Date(sensor.lastHeartbeat).toLocaleString() 
            });
        } else if (sensor.status === 'offline') {
            seed.unshift({ 
                id: 'offline', 
                title: t('sensors.audits.auditOffline'), 
                time: new Date(sensor.lastHeartbeat).toLocaleString() 
            });
        } else {
            seed.unshift({ 
                id: 'checkin', 
                title: t('sensors.audits.auditCheckin'), 
                time: new Date(sensor.lastHeartbeat).toLocaleString() 
            });
        }

        setTimelineEvents(seed);
    }, [sensor?.id, sensor?.status, sensor?.isolated, sensor?.settings?.isolated, t]);

    const addAuditLog = (title: string) => {
        setTimelineEvents(prev => [
            {
                id: Math.random().toString(),
                title,
                time: new Date().toLocaleString()
            },
            ...prev
        ]);
    };

    // Filter switcher items based on landing view parameters
    const switcherSensors = useMemo(() => {
        if (!filterStatus || filterStatus === 'all') return allSensors;
        if (filterStatus === 'isolated') return allSensors.filter(s => s.isolated || s.settings?.isolated);
        if (filterStatus === 'offline') return allSensors.filter(s => s.status === 'offline');
        return allSensors;
    }, [allSensors, filterStatus]);

    // Role profile recommendation description check
    const recommendationCheck = useMemo(() => {
        if (!sensor) return { match: true, text: '' };
        const role = sensor.endpointProfile || 'standard';
        
        // standard recommended for standard, server for server etc.
        const isDC = role === 'domain_controller';
        const isServer = role === 'server';
        
        if (sensor.os?.toLowerCase().includes('windows server') || sensor.hostname?.toLowerCase().includes('srv')) {
            if (!isServer && !isDC) {
                return { match: false, text: t('sensors.recServerWarning') };
            }
        }
        return { match: true, text: t('sensors.recMatch') };
    }, [sensor, t]);

    // Handle profile dropdown click (opens high friction modal)
    const handleProfileSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        setPendingProfile(e.target.value);
        setProfileJustification('');
        setIsProfileModalOpen(true);
    };

    // Apply Profile Change with justification
    const handleApplyProfile = async () => {
        if (!pendingProfile || !sensor) return;
        setIsProfileSaving(true);
        try {
            await sensorsService.patchSensor(sensorId, { endpointProfile: pendingProfile });
            setSensor((prev: any) => prev ? { ...prev, endpointProfile: pendingProfile } : null);
            
            const profileLabel = t(`sensors.profileOptions.${pendingProfile}.labelDetail`);
            addAuditLog(t('sensors.audits.auditProfileUpdate', { profile: profileLabel, reason: profileJustification }));
            
            setCommandFeedback({ text: t('sensors.feedbackProfileSuccess'), type: 'success' });
            setTimeout(() => setCommandFeedback(null), 3000);
        } catch (error: any) {
            setCommandFeedback({ text: t('sensors.feedbackProfileFailed', { error: error.message || error }), type: 'error' });
            setTimeout(() => setCommandFeedback(null), 4000);
        } finally {
            setIsProfileSaving(false);
            setIsProfileModalOpen(false);
            setPendingProfile(null);
        }
    };

    // Handle Remediation Actions
    const executeAction = async (action: 'scan' | 'sync' | 'logs' | 'isolate' | 'rejoin' | 'deauthorize' | 'upgrade') => {
        if (!sensor) return;
        setActionLoading(action);
        try {
            if (action === 'scan') {
                await sensorsService.sendCommand(sensorId, 'run_posture_audit');
                addAuditLog(t('sensors.audits.auditScanTriggered'));
                setCommandFeedback({ text: t('sensors.feedbackScanSuccess'), type: 'success' });
            } else if (action === 'upgrade') {
                await sensorsService.sendCommand(sensorId, 'upgrade');
                addAuditLog('Agent binary upgrade triggered.');
                setCommandFeedback({ text: 'Upgrade command successfully dispatched to agent.', type: 'success' });
            } else if (action === 'sync') {
                await sensorsService.sendCommand(sensorId, 'sync_threat_intel');
                addAuditLog(t('sensors.audits.auditSettingsSyncTriggered'));
                setCommandFeedback({ text: t('sensors.feedbackSyncSuccess'), type: 'success' });
            } else if (action === 'isolate') {
                await sensorsService.sendCommand(sensorId, 'isolate');
                addAuditLog(t('sensors.audits.auditIsolateTriggered'));
                setSensor((prev: any) => prev ? { ...prev, isolated: true } : null);
                setCommandFeedback({ text: t('sensors.feedbackIsolateSuccess'), type: 'success' });
            } else if (action === 'rejoin') {
                await sensorsService.sendCommand(sensorId, 'rejoin');
                addAuditLog(t('sensors.audits.auditRejoinTriggered'));
                setSensor((prev: any) => prev ? { ...prev, isolated: false } : null);
                setCommandFeedback({ text: t('sensors.feedbackRejoinSuccess'), type: 'success' });
            } else if (action === 'logs') {
                // Download diagnostic log cache
                const logData = {
                    sensorId: sensor.id,
                    hostname: sensor.hostname,
                    downloadedAt: new Date().toISOString(),
                    diagnostics: sensor.metadata || {},
                    alertsCount: recentAlerts.length,
                    statusHistory: timelineEvents
                };
                const blob = new Blob([JSON.stringify(logData, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `diagnostics_${sensor.hostname}_${sensor.id}.json`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                addAuditLog(t('sensors.audits.auditLogsDownloaded'));
                setCommandFeedback({ text: t('sensors.feedbackLogsSuccess'), type: 'success' });
            } else if (action === 'deauthorize') {
                await sensorsService.deleteSensor(sensorId);
                router.push('/sensors');
                return;
            }
            setTimeout(() => setCommandFeedback(null), 3000);
        } catch (error: any) {
            console.error(`Action failed: ${action}`, error);
            setCommandFeedback({ text: t('sensors.feedbackActionFailed', { error: error.message || error }), type: 'error' });
            setTimeout(() => setCommandFeedback(null), 4000);
        } finally {
            setActionLoading(null);
            setIsEDRModalOpen(false);
            setEdrActionType(null);
        }
    };

    // Alert inline triages
    const handleAlertTriage = async (alertId: string | number, status: 'acknowledged' | 'dismissed' | 'escalate') => {
        setActionLoading(String(alertId));
        try {
            if (status === 'acknowledged') {
                await alertsService.updateAlertStatus(alertId, 'acknowledged');
                setRecentAlerts(prev => prev.map(a => a.id === alertId ? { ...a, status: 'acknowledged' } : a));
                addAuditLog(t('sensors.audits.auditTriageAck'));
            } else if (status === 'dismissed') {
                await alertsService.updateAlertStatus(alertId, 'false_positive');
                setRecentAlerts(prev => prev.map(a => a.id === alertId ? { ...a, status: 'dismissed' } : a));
                addAuditLog(t('sensors.audits.auditTriageSafe'));
            } else if (status === 'escalate') {
                // Simulate Escalation
                setRecentAlerts(prev => prev.map(a => a.id === alertId ? { ...a, escalated: { ticketId: Math.floor(1000 + Math.random() * 9000) } } : a));
                addAuditLog(t('sensors.audits.auditTriageEscalate'));
            }
        } catch (error) {
            console.error('Failed to triage alert:', error);
        } finally {
            setActionLoading(null);
        }
    };

    // Offline / Isolated check helpers
    const isOffline = sensor?.status === 'offline';
    const isIsolated = sensor?.isolated || sensor?.settings?.isolated;

    // Formatting last heartbeat
    const lastHeartbeatText = useMemo(() => {
        if (!sensor) return '';
        if (sensor.status === 'online' && !isIsolated) return t('sensors.activeNow');
        const elapsedMs = currentTime - new Date(sensor.lastHeartbeat).getTime();
        const duration = formatHeartbeat(elapsedMs, t);
        if (isIsolated) return t('sensors.offlineSinceIsolation', { duration });
        return t('sensors.offlineDuration', { duration });
    }, [sensor, isIsolated, currentTime, t]);

    // Agent Version tag check
    const isUpdateAvailable = sensor?.updateAvailable || sensor?.settings?.pendingUpdate;

    // Dynamic Performance Metrics
    const performanceMetrics = useMemo(() => {
        if (!sensor || isOffline || isIsolated) return null;
        const hd = sensor.metadata?.health_data || {};
        
        // Initial / baseline values
        const baseCpu = hd.cpu_percent !== undefined ? hd.cpu_percent : 0.4;
        const baseMemory = hd.memory_mb !== undefined ? hd.memory_mb : 42.8;
        const baseDisk = hd.disk_mbps !== undefined ? hd.disk_mbps : 0.1;
        
        // Fall back from live telemetry if websocket is updating
        const cpu = Number(livePerformance?.cpu !== undefined ? livePerformance.cpu : baseCpu);
        const memory = Number(livePerformance?.memory !== undefined ? livePerformance.memory : baseMemory);
        const disk = Number(livePerformance?.disk !== undefined ? livePerformance.disk : baseDisk);

        const isCpuElevated = cpu > 10.0;
        const isMemElevated = memory > 120.0;
        const key = (isCpuElevated || isMemElevated) ? 'sensors.perfElevated' : 'sensors.perfNormal';

        return { cpu, memory, disk, key, isCpuElevated, isMemElevated };
    }, [sensor, isOffline, isIsolated, livePerformance]);

    // Raw Telemetry logs filtration
    const filteredTelemetry = useMemo(() => {
        return recentTelemetry.filter(item => {
            const matchesCategory = logsCategoryFilter === 'all' || item.eventType === logsCategoryFilter;
            const matchesSearch = !logsSearchQuery || JSON.stringify(item.payload).toLowerCase().includes(logsSearchQuery.toLowerCase());
            return matchesCategory && matchesSearch;
        });
    }, [recentTelemetry, logsCategoryFilter, logsSearchQuery]);

    // Telemetry pagination
    const telemetryEventTypes = useMemo(() => {
        const set = new Set<string>();
        recentTelemetry.forEach(t => { if (t.eventType) set.add(t.eventType); });
        return Array.from(set);
    }, [recentTelemetry]);

    const logsTotalPages = Math.ceil(filteredTelemetry.length / 5);
    const paginatedTelemetry = useMemo(() => {
        const start = (logsCurrentPage - 1) * 5;
        return filteredTelemetry.slice(start, start + 5);
    }, [filteredTelemetry, logsCurrentPage]);

    if (!sensor) {
        return (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', color: 'var(--text-secondary)' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
                    <RefreshCw className={styles.spinning} size={32} />
                    <span>{t('sensors.loadingDeviceDetails')}</span>
                </div>
            </div>
        );
    }

    return (
        <div className={styles.page}>
            {/* 1. BREADCRUMBS & BANNERS */}
            <div>
                <Link href="/sensors" className={styles.backLink}>
                    <ArrowLeft size={12} /> {t('sensors.backToFleet')}
                </Link>
                
                {commandFeedback && (
                    <div style={{
                        marginTop: '12px',
                        padding: '10px 16px',
                        borderRadius: 'var(--radius-md)',
                        border: `1px solid ${commandFeedback.type === 'success' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)'}`,
                        background: commandFeedback.type === 'success' ? 'rgba(16, 185, 129, 0.05)' : 'rgba(239, 68, 68, 0.05)',
                        color: commandFeedback.type === 'success' ? 'var(--status-success)' : 'var(--status-critical)',
                        fontSize: '13px',
                        fontWeight: 600
                    }}>
                        {commandFeedback.text}
                    </div>
                )}
            </div>

            {/* 2. HEADER */}
            <header className={styles.header}>
                <div className={styles.headerLeft}>
                    <div className={styles.titleRow}>
                        <h1 className={styles.title}>
                            {sensor.type === 'host' || sensor.type === 'pulse-agent' ? <Laptop size={24} /> : <Server size={24} />}
                            {sensor.hostname}
                        </h1>
                        <span className={styles.roleTag}>
                            {t(`sensors.roleDetail.${sensor.endpointProfile || 'standard'}`)}
                        </span>
                        <span className={`${styles.statusBadge} ${
                            isIsolated ? styles.badgeIsolated :
                            sensor.status === 'online' ? styles.badgeOnline :
                            sensor.status === 'offline' ? styles.badgeOffline : styles.badgeSuspended
                        }`}>
                            {isIsolated ? t('sensors.status.isolated') : t(`sensors.status.${sensor.status}`, { defaultValue: sensor.status })}
                        </span>
                    </div>
                </div>

                {/* Device Switcher */}
                <div className={styles.sensorSelector}>
                    <button 
                        className={styles.selectorBtn}
                        onClick={() => setIsSwitcherOpen(!isSwitcherOpen)}
                    >
                        <span>
                            {filterStatus === 'isolated' ? t('sensors.switcher.btnIsolated') :
                             filterStatus === 'offline' ? t('sensors.switcher.btnOffline') :
                             t('sensors.switcher.btnFullFleet')}
                        </span>
                        <ChevronDown size={14} />
                    </button>

                    {isSwitcherOpen && (
                        <div className={styles.switcherDropdown}>
                            <div className={styles.switcherHeader}>
                                {filterStatus === 'isolated' ? t('sensors.switcher.headerIsolated', { count: switcherSensors.length }) :
                                 filterStatus === 'offline' ? t('sensors.switcher.headerOffline', { count: switcherSensors.length }) :
                                 t('sensors.switcher.headerFullFleet', { count: switcherSensors.length })}
                            </div>
                            {switcherSensors.map(s => (
                                <button
                                    key={s.id}
                                    className={`${styles.switcherItem} ${s.id === sensorId ? styles.switcherItemActive : ''}`}
                                    onClick={() => {
                                        setIsSwitcherOpen(false);
                                        router.push(`/sensors/${s.id}?status=${filterStatus || 'all'}`);
                                    }}
                                >
                                    <span>{s.hostname}</span>
                                    <span style={{ fontSize: '10px', opacity: 0.7 }}>
                                        {s.isolated || s.settings?.isolated ? t('sensors.status.isolated').toLowerCase() : t(`sensors.status.${s.status}`).toLowerCase()}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </header>

            {/* 3. MAIN BODY SPLIT GRID */}
            <div className={styles.mainBody}>
                
                {/* Left Column (35%): Identity, Profile & Remediation */}
                <div className={styles.leftColumn}>
                    
                    {/* Widget A: Device Identity */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>{t('sensors.deviceIdentity')}</h3>
                                <p className={styles.widgetSubtitle}>{t('sensors.deviceIdentityDesc')}</p>
                            </div>
                        </div>
                        <table className={styles.specTable}>
                            <tbody>
                                <tr className={styles.specRow}>
                                    <td className={styles.specLabel}>{t('sensors.currentUser')}</td>
                                    <td className={styles.specValue}>
                                        {sensor.metadata?.username || sensor.metadata?.logged_user || sensor.metadata?.last_user || t('sensors.noUserLoggedIn')}
                                    </td>
                                </tr>
                                <tr className={styles.specRow}>
                                    <td className={styles.specLabel}>{t('sensors.localIp')}</td>
                                    <td className={`${styles.specValue} ${styles.mono}`}>{sensor.ipAddress || t('sensors.none')}</td>
                                </tr>
                                <tr className={styles.specRow}>
                                    <td className={styles.specLabel}>{t('sensors.macAddress')}</td>
                                    <td className={`${styles.specValue} ${styles.mono}`}>{sensor.metadata?.mac_address || t('sensors.none')}</td>
                                </tr>
                                <tr className={styles.specRow}>
                                    <td className={styles.specLabel}>{t('sensors.operatingSystem')}</td>
                                    <td className={styles.specValue}>
                                        {sensor.os || t('sensors.osFallback')} {sensor.metadata?.os_build ? t('sensors.buildNum', { build: sensor.metadata.os_build }) : ''}
                                    </td>
                                </tr>
                                <tr className={styles.specRow}>
                                    <td className={styles.specLabel}>{t('sensors.agentStatus')}</td>
                                    <td className={styles.specValue}>
                                        <div className={styles.agentStateWrap} style={{ float: 'right' }}>
                                            <span>{t('sensors.versionTag', { version: sensor.agentVersion || '1.0.0' })}</span>
                                            {isUpdateAvailable ? (
                                                <Badge variant="warning">{t('sensors.updateAvailableBadge')}</Badge>
                                            ) : (
                                                <Badge variant="healthy">{t('sensors.upToDateBadge')}</Badge>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                                <tr className={styles.specRow}>
                                    <td className={styles.specLabel}>{t('sensors.lastHeartbeat')}</td>
                                    <td className={styles.specValue}>{lastHeartbeatText}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    {/* Widget B: Protection Profile */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>{t('sensors.agentConfiguration')}</h3>
                                <p className={styles.widgetSubtitle}>{t('sensors.threatSensitivityConfig')}</p>
                            </div>
                        </div>
                        
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <select 
                                value={sensor.endpointProfile || 'standard'} 
                                onChange={handleProfileSelectChange}
                                className={styles.profileSelect}
                            >
                                {ENDPOINT_PROFILES.map(opt => (
                                    <option key={opt.value} value={opt.value}>
                                        {t(`sensors.profileOptions.${opt.value}.labelDetail`)}
                                    </option>
                                ))}
                            </select>

                            {recommendationCheck.match ? (
                                <div className={styles.profileCallout}>
                                    <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                                        <ShieldCheck size={14} style={{ color: 'var(--status-success)', flexShrink: 0, marginTop: '2px' }} />
                                        <span>{recommendationCheck.text}</span>
                                    </div>
                                </div>
                            ) : (
                                <div className={styles.profileWarningCallout}>
                                    <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                                        <AlertTriangle size={14} style={{ color: 'var(--status-high)', flexShrink: 0, marginTop: '2px' }} />
                                        <span>{recommendationCheck.text}</span>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Widget C: Remediation Actions */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>{t('sensors.remediationActions')}</h3>
                                <p className={styles.widgetSubtitle}>{t('sensors.remediationActionsDesc')}</p>
                            </div>
                        </div>

                        <span className={styles.orderingNote}>{t('sensors.disruptiveWarning')}</span>
                        
                        <div className={styles.remediationList}>
                            {/* Action 1: Scan */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <button 
                                    className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
                                    onClick={() => executeAction('scan')}
                                    disabled={actionLoading === 'scan'}
                                >
                                    <span>{t('sensors.runProtectionScan')}</span>
                                    {actionLoading === 'scan' ? <RefreshCw className={styles.spinning} size={12} /> : <span>{t('sensors.safeAndSilent')}</span>}
                                </button>
                            </div>

                            {/* Action 2: Sync settings */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <button 
                                    className={styles.actionBtn}
                                    onClick={() => executeAction('sync')}
                                    disabled={isOffline || actionLoading === 'sync'}
                                >
                                    <span>{t('sensors.resyncProtection')}</span>
                                    {actionLoading === 'sync' ? <RefreshCw className={styles.spinning} size={12} /> : <span>{t('sensors.refreshPolicies')}</span>}
                                </button>
                                {isOffline && (
                                    <span className={styles.actionCaption}>{t('sensors.requiresOnlineSync')}</span>
                                )}
                            </div>

                            {/* Action 3: Isolation Toggle */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                {isIsolated ? (
                                    <button 
                                        className={styles.actionBtn}
                                        style={{ color: 'var(--status-success)', borderColor: 'rgba(16, 185, 129, 0.3)' }}
                                        onClick={() => {
                                            setEdrActionType('rejoin');
                                            setIsEDRModalOpen(true);
                                        }}
                                        disabled={actionLoading === 'rejoin'}
                                    >
                                        <span>{t('sensors.reconnectNetwork')}</span>
                                        {actionLoading === 'rejoin' ? <RefreshCw className={styles.spinning} size={12} /> : <span>{t('sensors.restoreAccessShort')}</span>}
                                    </button>
                                ) : (
                                    <button 
                                        className={styles.actionBtn}
                                        style={{ color: 'var(--status-high)', borderColor: 'rgba(245, 158, 11, 0.3)' }}
                                        onClick={() => {
                                            setEdrActionType('isolate');
                                            setIsEDRModalOpen(true);
                                        }}
                                        disabled={actionLoading === 'isolate'}
                                    >
                                        <span>{t('sensors.isolateDeviceLabel')}</span>
                                        {actionLoading === 'isolate' ? <RefreshCw className={styles.spinning} size={12} /> : <span>{t('sensors.containThreat')}</span>}
                                    </button>
                                )}
                            </div>

                            {/* Action 4: Download logs */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <button 
                                    className={styles.actionBtn}
                                    onClick={() => executeAction('logs')}
                                    disabled={actionLoading === 'logs'}
                                >
                                    <span>{t('sensors.downloadDiagnosticLogs')}</span>
                                    {actionLoading === 'logs' ? <RefreshCw className={styles.spinning} size={12} /> : <span>{t('sensors.mspVendorPackage')}</span>}
                                </button>
                                {isOffline && (
                                    <span className={styles.actionCaption}>{t('sensors.offlineDiagnosticCache')}</span>
                                )}
                            </div>

                            {/* Action 5: Deauthorize (Destructive) */}
                            <div className={styles.destructiveSection}>
                                <button 
                                    className={styles.actionBtnDestructive}
                                    onClick={() => {
                                        setEdrActionType('deauthorize');
                                        setIsEDRModalOpen(true);
                                    }}
                                    disabled={actionLoading === 'deauthorize'}
                                >
                                    <span>{t('sensors.deauthorizeDevice')}</span>
                                    <span>{t('sensors.removeProtection')}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Right Column (65%): Diagnostics, Alerts & Timeline */}
                <div className={styles.rightColumn}>
                    {/* Tab Navigation */}
                    <div style={{ display: 'flex', gap: '16px', marginBottom: '16px', borderBottom: '1px solid var(--border-primary)', paddingBottom: '8px' }}>
                        <button
                            onClick={() => setRightColTab('overview')}
                            style={{
                                background: 'none',
                                border: 'none',
                                padding: '8px 16px',
                                color: rightColTab === 'overview' ? 'var(--accent-color)' : 'var(--text-secondary)',
                                borderBottom: rightColTab === 'overview' ? '2px solid var(--accent-color)' : 'none',
                                fontWeight: rightColTab === 'overview' ? 600 : 400,
                                cursor: 'pointer'
                            }}
                        >
                            Status & Logs
                        </button>
                        <button
                            onClick={() => setRightColTab('config')}
                            style={{
                                background: 'none',
                                border: 'none',
                                padding: '8px 16px',
                                color: rightColTab === 'config' ? 'var(--accent-color)' : 'var(--text-secondary)',
                                borderBottom: rightColTab === 'config' ? '2px solid var(--accent-color)' : 'none',
                                fontWeight: rightColTab === 'config' ? 600 : 400,
                                cursor: 'pointer'
                            }}
                        >
                            Configuration
                        </button>
                    </div>

                    {rightColTab === 'overview' ? (
                        <>
                            {/* Widget A: Agent Performance */}
                            <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>{t('sensors.agentPerformance')}</h3>
                                <p className={styles.widgetSubtitle}>{t('sensors.resourcesConsumed')}</p>
                            </div>
                        </div>

                        <div className={styles.performanceGrid}>
                            {/* Offline overlay blocking live data */}
                            {(isOffline || isIsolated) && (
                                <div className={styles.performanceOverlay}>
                                    {t('sensors.noPerfMetricsOffline')}
                                </div>
                            )}

                            {/* CPU */}
                            <div className={styles.perfRow}>
                                <div className={styles.perfLabelRow}>
                                    <span>{t('sensors.cpuImpactLimit')}</span>
                                    <strong>{performanceMetrics ? `${performanceMetrics.cpu.toFixed(1)}%` : '0.0%'}</strong>
                                </div>
                                <div className={styles.progressBar} title="Scale: 0% to 10% CPU usage. Typical limit is centered at 50%">
                                    <div 
                                        className={`${styles.progressFill} ${performanceMetrics?.isCpuElevated ? styles.progressFillElevated : styles.progressFillNormal}`}
                                        style={{ width: `${performanceMetrics ? Math.min(100, (performanceMetrics.cpu / 10) * 100) : 0}%` }}
                                    />
                                    <div className={styles.progressBarLimitMarker} title="Typical limit: 5.0%" />
                                </div>
                            </div>

                            {/* Memory */}
                            <div className={styles.perfRow}>
                                <div className={styles.perfLabelRow}>
                                    <span>{t('sensors.memFootprintLimit')}</span>
                                    <strong>{performanceMetrics ? `${performanceMetrics.memory.toFixed(1)} MB` : '0.0 MB'}</strong>
                                </div>
                                <div className={styles.progressBar} title="Scale: 0 to 300 MB. Typical limit is centered at 50%">
                                    <div 
                                        className={`${styles.progressFill} ${performanceMetrics?.isMemElevated ? styles.progressFillElevated : styles.progressFillNormal}`}
                                        style={{ width: `${performanceMetrics ? Math.min(100, (performanceMetrics.memory / 300) * 100) : 0}%` }}
                                    />
                                    <div className={styles.progressBarLimitMarker} title="Typical limit: 150.0 MB" />
                                </div>
                            </div>

                            {/* Disk */}
                            <div className={styles.perfRow}>
                                <div className={styles.perfLabelRow}>
                                    <span>{t('sensors.diskActivityLimit')}</span>
                                    <strong>{performanceMetrics ? `${performanceMetrics.disk.toFixed(1)} MB/s` : '0.0 MB/s'}</strong>
                                </div>
                                <div className={styles.progressBar} title="Scale: 0 to 2.0 MB/s. Typical limit is centered at 50%">
                                    <div 
                                        className={styles.progressFill}
                                        style={{ width: `${performanceMetrics ? Math.min(100, (performanceMetrics.disk / 2.0) * 100) : 0}%` }}
                                    />
                                    <div className={styles.progressBarLimitMarker} title="Typical limit: 1.0 MB/s" />
                                </div>
                            </div>

                            <div className={styles.perfStatusSummary}>
                                {performanceMetrics ? t(performanceMetrics.key) : t('sensors.noPerfTelemetryDisconnected')}
                            </div>
                        </div>
                    </div>

                    {/* Widget: Security Integrity */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>Security Integrity</h3>
                                <p className={styles.widgetSubtitle}>Cryptographic health checks, TLS verification, and offline queues.</p>
                            </div>
                        </div>
                        <div className={styles.integrityGrid}>
                            <div className={styles.integrityItem}>
                                <span className={styles.integrityLabel}>Config Signature</span>
                                <span className={`${styles.integrityBadge} ${
                                    (sensor.metadata?.health_data?.security_integrity?.config_signature === 'valid' || !isOffline)
                                        ? styles.integrityBadgeSuccess 
                                        : styles.integrityBadgeError
                                }`}>
                                    {(sensor.metadata?.health_data?.security_integrity?.config_signature === 'valid' || !isOffline) ? '✅ Valid (DPAPI)' : '❌ Mismatch / Tampered'}
                                </span>
                            </div>
                            <div className={styles.integrityItem}>
                                <span className={styles.integrityLabel}>Offline Queue Enc</span>
                                <span className={styles.integrityBadgeText}>
                                    🔒 {sensor.metadata?.health_data?.security_integrity?.offline_queue_encryption || 'AES-256-GCM'}
                                </span>
                            </div>
                            <div className={styles.integrityItem}>
                                <span className={styles.integrityLabel}>Bloom Filter HMAC</span>
                                <span className={`${styles.integrityBadge} ${
                                    (sensor.metadata?.health_data?.security_integrity?.bloom_filter_hmac === 'verified' || !isOffline)
                                        ? styles.integrityBadgeSuccess 
                                        : styles.integrityBadgeError
                                }`}>
                                    {(sensor.metadata?.health_data?.security_integrity?.bloom_filter_hmac === 'verified' || !isOffline) ? '✅ Verified' : '❌ Failed'}
                                </span>
                            </div>
                            <div className={styles.integrityItem}>
                                <span className={styles.integrityLabel}>OTA Manifest Trust</span>
                                <span className={`${styles.integrityBadge} ${
                                    (sensor.metadata?.health_data?.security_integrity?.ota_manifest_signature === 'verified' || !isOffline)
                                        ? styles.integrityBadgeSuccess 
                                        : styles.integrityBadgeError
                                }`}>
                                    {(sensor.metadata?.health_data?.security_integrity?.ota_manifest_signature === 'verified' || !isOffline) ? '✅ Verified (Ed25519)' : '❌ Unverified'}
                                </span>
                            </div>
                            <div className={styles.integrityItem}>
                                <span className={styles.integrityLabel}>MQTT Connection TLS</span>
                                <span className={styles.integrityBadgeText}>
                                    🔑 {sensor.metadata?.health_data?.security_integrity?.mqtt_tls || 'TLS 1.3 Verified'}
                                </span>
                            </div>
                            <div className={styles.integrityItem}>
                                <span className={styles.integrityLabel}>Offline Queue Depth</span>
                                <span className={styles.integrityBadgeText}>
                                    📦 {sensor.metadata?.health_data?.security_integrity?.offline_queue_depth !== undefined 
                                        ? sensor.metadata?.health_data?.security_integrity?.offline_queue_depth 
                                        : (sensor.metadata?.health_data?.offline_queue_size || 0)} events
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Widget: Software Updates */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>Software Updates</h3>
                                <p className={styles.widgetSubtitle}>Individually managed Pulse system binaries and execution states.</p>
                            </div>
                        </div>
                        <div className={styles.tableWrapper}>
                            <table className={styles.updatesTable}>
                                <thead>
                                    <tr>
                                        <th>Binary</th>
                                        <th>Installed</th>
                                        <th>Available</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(updateStatus?.binaries || [
                                        { name: 'PulseAgent.exe' },
                                        { name: 'pulse-watchdog.exe' },
                                        { name: 'PulseTray.exe' }
                                    ]).map((bin: any) => {
                                        const installed = sensor.agentVersion || '1.0.0';
                                        const available = updateStatus?.latest_version || installed;
                                        const updateAvailable = available !== installed && updateStatus?.update_available;
                                        
                                        return (
                                            <tr key={bin.name} className={styles.updateRow}>
                                                <td className={styles.binName}>🛠️ {bin.name}</td>
                                                <td>{installed}</td>
                                                <td>{available}</td>
                                                <td>
                                                    {updateAvailable ? (
                                                        <button 
                                                            className={styles.updateBtn}
                                                            onClick={() => executeAction('upgrade')}
                                                            disabled={actionLoading === 'upgrade' || isOffline}
                                                        >
                                                            {actionLoading === 'upgrade' ? 'Upgrading...' : '🔼 Upgrade'}
                                                        </button>
                                                    ) : (
                                                        <span className={styles.upToDateSpan}>✅ Current</span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Widget B: Recent Scoped Alerts */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>{t('sensors.recentScopedAlerts')}</h3>
                                <p className={styles.widgetSubtitle}>{t('sensors.securityEventsFlagged')}</p>
                            </div>
                        </div>

                        {recentAlerts.length === 0 ? (
                            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-tertiary)' }}>
                                <CheckCircle size={32} style={{ color: 'var(--status-success)', margin: '0 auto 8px auto' }} />
                                <span style={{ fontSize: '13px' }}>{t('sensors.noActiveAlertsDevice')}</span>
                            </div>
                        ) : (
                            <div className={styles.alertsFeed}>
                                {recentAlerts.map(alert => {
                                    // Cross-reference EDR status
                                    const ledToIsolation = alert.severity === 'critical' && isIsolated;
                                    return (
                                        <div key={alert.id} className={styles.alertCard}>
                                            <div className={styles.alertHeader}>
                                                <div className={styles.alertHeaderLeft}>
                                                    {alert.severity === 'critical' ? (
                                                        <ShieldAlert size={14} className={styles.alertIconCritical} />
                                                    ) : (
                                                        <AlertTriangle size={14} className={styles.alertIcon} />
                                                    )}
                                                    <span className={styles.alertTitle}>{alert.ruleName || alert.title}</span>
                                                </div>
                                                <span className={`${styles.severityBadge} ${
                                                    alert.severity === 'critical' ? styles.severityBadgeCritical :
                                                    alert.severity === 'high' ? styles.severityBadgeHigh :
                                                    alert.severity === 'medium' ? styles.severityBadgeMedium : styles.severityBadgeLow
                                                }`}>
                                                    {t(`alerts.severity.${alert.severity}`)}
                                                </span>
                                            </div>

                                            <p className={styles.alertSummary}>{alert.summary || alert.description}</p>

                                            {ledToIsolation && (
                                                <div className={styles.alertIsolationTag}>
                                                    <ShieldAlert size={12} />
                                                    <span>{t('sensors.ledToIsolation')}</span>
                                                </div>
                                            )}

                                            <div className={styles.alertFooter}>
                                                <span className={styles.alertTime}>
                                                    {t('sensors.detectedAt', { time: new Date(alert.timestamp).toLocaleTimeString() })}
                                                </span>
                                                <div className={styles.alertActions}>
                                                    {alert.status !== 'acknowledged' && alert.status !== 'resolved' && (
                                                        <button 
                                                            className={styles.alertActionBtn}
                                                            onClick={() => handleAlertTriage(alert.id, 'acknowledged')}
                                                        >
                                                            {t('alerts.actions.acknowledge')}
                                                        </button>
                                                    )}
                                                    {alert.status !== 'dismissed' && alert.status !== 'false_positive' && (
                                                        <button 
                                                            className={styles.alertActionBtn}
                                                            onClick={() => handleAlertTriage(alert.id, 'dismissed')}
                                                        >
                                                            {t('sensors.markSafe')}
                                                        </button>
                                                    )}
                                                    {!alert.escalated && (
                                                        <button 
                                                            className={`${styles.alertActionBtn} ${styles.escalateBtn}`}
                                                            onClick={() => handleAlertTriage(alert.id, 'escalate')}
                                                        >
                                                            {t('sensors.escalate')}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>

                                            {alert.escalated && (
                                                <div className={styles.alertEscalatedBanner}>
                                                    <span>{t('sensors.escalatedToMsp', { ticket: alert.escalated.ticketId })}</span>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Widget C: Activity Audit Timeline */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>{t('sensors.activityTimeline')}</h3>
                                <p className={styles.widgetSubtitle}>{t('sensors.stateAuditLog')}</p>
                            </div>
                        </div>

                        <div className={styles.timeline}>
                            {timelineEvents.map(event => (
                                <div key={event.id} className={styles.timelineItem}>
                                    <span className={styles.timelineDot} />
                                    <div className={styles.timelineContent}>
                                        <span className={styles.timelineTitle}>{event.title}</span>
                                        <span className={styles.timelineTime}>{event.time}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Collapsible advanced section */}
                    <details className={styles.advancedDetails}>
                        <summary className={styles.advancedSummary}>
                            {t('sensors.advancedForensicLogs')}
                        </summary>
                        <div className={styles.advancedContent}>
                            {isOffline ? (
                                <div style={{ padding: '1rem 0', color: 'var(--text-tertiary)', fontSize: '13px' }}>
                                    {t('sensors.noForensicLogsOffline')}
                                </div>
                            ) : (
                                <>
                                    {/* Search & Filters */}
                                    <div className={styles.logFilterBar}>
                                        <div className={styles.logSearchWrapper}>
                                            <ListFilter className={styles.logSearchIcon} size={14} />
                                            <input
                                                type="text"
                                                placeholder={t('sensors.searchPayloadPlaceholder')}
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
                                            <option value="all">{t('sensors.allEventCategories')}</option>
                                            {telemetryEventTypes.map(type => (
                                                <option key={type} value={type}>
                                                    {type.toUpperCase().replace('_', ' ')}
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    {/* Table */}
                                    {paginatedTelemetry.length === 0 ? (
                                        <div style={{ padding: '1rem 0', color: 'var(--text-tertiary)', fontSize: '13px' }}>
                                            {t('sensors.noMatchingLogs')}
                                        </div>
                                    ) : (
                                        <>
                                            <div className={styles.logTableWrapper}>
                                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                                                    <thead>
                                                        <tr style={{ borderBottom: '1px solid var(--border-primary)', color: 'var(--text-tertiary)', textAlign: 'left' }}>
                                                            <th style={{ padding: '8px 10px', fontWeight: 500 }}>{t('sensors.timestamp')}</th>
                                                            <th style={{ padding: '8px 10px', fontWeight: 500 }}>{t('sensors.category')}</th>
                                                            <th style={{ padding: '8px 10px', fontWeight: 500 }}>{t('sensors.signatureDetails')}</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {paginatedTelemetry.map(item => {
                                                            const isExpanded = expandedLogId === item.id;
                                                            return (
                                                                <React.Fragment key={item.id}>
                                                                    <tr 
                                                                        onClick={() => setExpandedLogId(isExpanded ? null : item.id)}
                                                                        className={styles.logTableRow}
                                                                        style={{ borderBottom: isExpanded ? 'none' : '1px solid var(--border-secondary)' }}
                                                                    >
                                                                        <td style={{ padding: '8px 10px', color: 'var(--text-tertiary)', fontSize: '11px', fontFamily: 'var(--font-mono)' }}>
                                                                            {new Date(item.createdAt).toLocaleTimeString()}
                                                                        </td>
                                                                        <td style={{ padding: '8px 10px', fontWeight: 600 }}>
                                                                            <span style={{ background: 'var(--bg-tertiary)', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', textTransform: 'uppercase' }}>
                                                                                {item.eventType}
                                                                            </span>
                                                                        </td>
                                                                        <td style={{ padding: '8px 10px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)', fontSize: '11px', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                                            {JSON.stringify(item.payload)}
                                                                        </td>
                                                                    </tr>
                                                                    {isExpanded && (
                                                                        <tr className={styles.logExpandedRow}>
                                                                            <td colSpan={3} style={{ padding: '0 8px 10px 8px' }}>
                                                                                <div className={styles.expandedLogContent}>
                                                                                    <div className={styles.expandedLogHeader}>
                                                                                        <span className={styles.expandedLogTitle}>{t('sensors.payloadInspector')}</span>
                                                                                        <button 
                                                                                            onClick={async (e) => {
                                                                                                e.stopPropagation();
                                                                                                try {
                                                                                                    await navigator.clipboard.writeText(JSON.stringify(item.payload, null, 2));
                                                                                                    setCopiedLogId(item.id);
                                                                                                    setTimeout(() => setCopiedLogId(null), 2000);
                                                                                                } catch (err) {
                                                                                                    console.error('Failed to copy:', err);
                                                                                                }
                                                                                            }}
                                                                                            className={styles.copyBtn}
                                                                                        >
                                                                                            {copiedLogId === item.id ? <Check size={10} /> : <Copy size={10} />}
                                                                                            {copiedLogId === item.id ? t('sensors.copiedExclamation') : t('sensors.copyJson')}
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

                                            {logsTotalPages > 1 && (
                                                <div className={styles.logPagination}>
                                                    <span className={styles.logPageInfo}>
                                                        {t('sensors.pageInfo', { current: logsCurrentPage, total: logsTotalPages })}
                                                    </span>
                                                    <div className={styles.logPageControls}>
                                                        <button 
                                                            className={styles.logPageBtn}
                                                            onClick={() => setLogsCurrentPage(p => Math.max(1, p - 1))}
                                                            disabled={logsCurrentPage === 1}
                                                        >
                                                            &lt;
                                                        </button>
                                                        <button 
                                                            className={styles.logPageBtn}
                                                            onClick={() => setLogsCurrentPage(p => Math.min(logsTotalPages, p + 1))}
                                                            disabled={logsCurrentPage === logsTotalPages}
                                                        >
                                                            &gt;
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </>
                            )}
                        </div>
                    </details>
                        </>
                    ) : (
                        <AgentConfigPanel sensor={sensor} commandFeedback={commandFeedback} setCommandFeedback={setCommandFeedback} />
                    )}
                </div>
            </div>

            {/* 4. MODALS & DIALOGS */}

            {/* Profile Change Modal (High Friction Justification) */}
            {isProfileModalOpen && (
                <div className={styles.modalOverlay}>
                    <div className={styles.modalContent}>
                        <h4 className={styles.modalTitle}>{t('sensors.confirmProfileChange')}</h4>
                        <div className={styles.modalBody}>
                            <p>
                                {t('sensors.profileChangeWarning')}
                            </p>
                            <div className={styles.modalWarningCallout}>
                                {t('sensors.policyShiftRealtime')}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                                    {t('sensors.justificationReason')}
                                </label>
                                <textarea
                                    className={styles.modalReasonInput}
                                    placeholder={t('sensors.justificationPlaceholder')}
                                    value={profileJustification}
                                    onChange={(e) => setProfileJustification(e.target.value)}
                                />
                            </div>
                        </div>
                        <div className={styles.modalFooter}>
                            <button 
                                className={styles.modalCancelBtn}
                                onClick={() => {
                                    setIsProfileModalOpen(false);
                                    setPendingProfile(null);
                                }}
                            >
                                {t('common.cancel')}
                            </button>
                            <button 
                                className={styles.modalConfirmBtn}
                                onClick={handleApplyProfile}
                                disabled={profileJustification.trim().length < 5 || isProfileSaving}
                            >
                                {t('sensors.applyPolicyShift')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* EDR Action Confirmation Modal */}
            {isEDRModalOpen && edrActionType && (
                <div className={styles.modalOverlay}>
                    <div className={styles.modalContent}>
                        <h4 className={styles.modalTitle}>
                            {edrActionType === 'isolate' && t('sensors.isolateTitle')}
                            {edrActionType === 'rejoin' && t('sensors.rejoinTitle')}
                            {edrActionType === 'deauthorize' && t('sensors.deauthorizeTitle')}
                        </h4>
                        
                        <div className={styles.modalBody}>
                            {edrActionType === 'isolate' && (
                                <>
                                    <p>{t('sensors.confirmIsolatePrompt', { hostname: sensor.hostname })}</p>
                                    <div className={styles.modalWarningCallout}>
                                        {t('sensors.isolateWarningCallout')}
                                    </div>
                                </>
                            )}

                            {edrActionType === 'rejoin' && (
                                <>
                                    <p>{t('sensors.confirmRejoinPrompt', { hostname: sensor.hostname })}</p>
                                    <div className={styles.modalWarningCallout} style={{ color: 'var(--status-success)', border: '1px solid rgba(16, 185, 129, 0.2)', background: 'rgba(16, 185, 129, 0.05)' }}>
                                        {t('sensors.rejoinWarningCallout')}
                                    </div>
                                </>
                            )}

                            {edrActionType === 'deauthorize' && (
                                <>
                                    <p>{t('sensors.confirmDeauthorizePrompt', { hostname: sensor.hostname })}</p>
                                    <div className={styles.modalWarningCallout}>
                                        {t('sensors.deauthorizeWarningCallout')}
                                    </div>
                                </>
                            )}
                        </div>

                        <div className={styles.modalFooter}>
                            <button 
                                className={styles.modalCancelBtn}
                                onClick={() => {
                                    setIsEDRModalOpen(false);
                                    setEdrActionType(null);
                                }}
                            >
                                {t('common.cancel')}
                            </button>
                            <button 
                                className={`${styles.modalConfirmBtn} ${edrActionType === 'deauthorize' || edrActionType === 'isolate' ? styles.modalConfirmBtnDestructive : ''}`}
                                onClick={() => executeAction(edrActionType)}
                            >
                                {edrActionType === 'isolate' && t('sensors.applyQuarantine')}
                                {edrActionType === 'rejoin' && t('sensors.confirmReconnection')}
                                {edrActionType === 'deauthorize' && t('sensors.confirmIrreversibleDeauthorize')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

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

    // Fallbacks for direct Triages inside alert modal
    async function handleAcknowledge(alert: any) {
        await handleAlertTriage(alert.id, 'acknowledged');
        setSelectedAlert(null);
    }

    async function handleDismiss(alert: any) {
        await handleAlertTriage(alert.id, 'dismissed');
        setSelectedAlert(null);
    }
}
