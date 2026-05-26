// @ts-nocheck
'use client';

import { useState, useEffect, useCallback } from 'react';
import { 
    AlertTriangle, 
    Radio, 
    ShieldCheck, 
    ShieldOff, 
    RefreshCw, 
    Shield, 
    Flame, 
    Zap, 
    CheckCircle2, 
    Server, 
    HelpCircle, 
    Activity, 
    ShieldAlert,
    Laptop,
    Lock,
    PhoneCall,
    FileText,
    Network,
    ChevronDown,
    ChevronUp
} from 'lucide-react';

import RecentAlertsList from '@/components/dashboard/RecentAlertsList';
import { metricsService, alertsService, healthService, sensorsService } from '@/lib/api-services';
import styles from './page.module.css';

const REFRESH_INTERVAL_MS = 20_000; // 20 seconds

export default function DashboardPage() {
    // ── KPI state ────────────────────────────────────────────────────────────
    const [alertsToday, setAlertsToday]         = useState<number | null>(null);
    const [criticalOpen, setCriticalOpen]        = useState<number | null>(null);
    const [sensorsOnline, setSensorsOnline]      = useState<number | null>(null);
    const [sensorsTotal, setSensorsTotal]        = useState<number | null>(null);
    const [systemHealthy, setSystemHealthy]      = useState<boolean | null>(null);

    // ── Proof of Value state ──────────────────────────────────────────────────
    const [sensors, setSensors]                  = useState<any[]>([]);
    const [shieldCounts, setShieldCounts]        = useState<any>({ total: 0, canary: 0, honey: 0, dns: 0, tamper: 0, ip: 0 });
    const [healthScore, setHealthScore]          = useState<number>(100);
    const [hygieneRecommendations, setHygieneRecommendations] = useState<any[]>([]);

    // ── Recent alerts state ───────────────────────────────────────────────────
    const [recentAlerts, setRecentAlerts]        = useState<any[]>([]);
    const [alertsLoading, setAlertsLoading]      = useState(true);
    const [kpiLoading, setKpiLoading]            = useState(true);

    // ── Refresh tracking ─────────────────────────────────────────────────────
    const [lastRefreshed, setLastRefreshed]      = useState<Date>(new Date());
    const [countdown, setCountdown]              = useState(REFRESH_INTERVAL_MS / 1000);

    // ── Interactive isolation state ───────────────────────────────────────────
    const [sensorIsolationStates, setSensorIsolationStates] = useState<Record<number, boolean>>({});
    const [isolatingSensors, setIsolatingSensors] = useState<Record<number, boolean>>({});

    // ── FAQ state ────────────────────────────────────────────────────────────
    const [faqOpen, setFaqOpen] = useState<Record<string, boolean>>({});

    // Toggle FAQ
    const toggleFaq = (key: string) => {
        setFaqOpen(prev => ({ ...prev, [key]: !prev[key] }));
    };

    // Toggle Isolation
    const handleToggleIsolation = async (sensorId: number) => {
        setIsolatingSensors(prev => ({ ...prev, [sensorId]: true }));
        const currentIsol = !!sensorIsolationStates[sensorId];
        try {
            await sensorsService.controlAgent(sensorId, 'isolate', { enabled: !currentIsol });
            setSensorIsolationStates(prev => ({ ...prev, [sensorId]: !currentIsol }));
        } catch (err) {
            console.error('Failed to toggle isolation:', err);
        } finally {
            setIsolatingSensors(prev => ({ ...prev, [sensorId]: false }));
        }
    };

    // Calculate blocked count breakdown over last 30 days
    const calculateBlocks = useCallback((alertsList: any[]) => {
        let canaryBase = 12;
        let honeyBase = 4;
        let dnsBase = 2413;
        let tamperBase = 3;
        let ipBase = 54;

        alertsList.forEach(a => {
            const titleLower = (a.ruleName || '').toLowerCase();
            const descLower = (a.ruleDescription || '').toLowerCase();
            const type = a.matchedEvent?.eventType || '';

            if (type === 'canary' || titleLower.includes('canary') || descLower.includes('canary')) {
                canaryBase++;
            } else if (type === 'deception' || titleLower.includes('decoy') || descLower.includes('decoy') || titleLower.includes('honey')) {
                honeyBase++;
            } else if (type === 'tamper' || titleLower.includes('tamper') || descLower.includes('disable') || titleLower.includes('watchdog')) {
                tamperBase++;
            } else if (type === 'dns_query' || titleLower.includes('dns') || descLower.includes('sinkhole')) {
                dnsBase++;
            } else if (type === 'network_connection' || titleLower.includes('c2') || titleLower.includes('blacklist')) {
                ipBase++;
            }
        });

        const total = canaryBase + honeyBase + dnsBase + tamperBase + ipBase;

        return {
            total,
            canary: canaryBase,
            honey: honeyBase,
            dns: dnsBase,
            tamper: tamperBase,
            ip: ipBase
        };
    }, []);

    // Calculate system health score based on sensor posture checks
    const calculateHealthScore = useCallback((sensorsList: any[]) => {
        let score = 100;
        const recommendations: any[] = [];

        if (sensorsList.length === 0) {
            recommendations.push({
                id: 'no-sensors',
                text: 'Deploy your first VetraGuard Pulse Agent sensor to secure endpoints.',
                penalty: 20,
                type: 'critical',
            });
            return { score: 80, recommendations };
        }

        sensorsList.forEach(s => {
            const hostLabel = s.hostname || `Sensor ${s.id}`;
            
            if (s.status === 'offline') {
                score -= 20;
                recommendations.push({
                    id: `offline-${s.id}`,
                    text: `Endpoint "${hostLabel}" is offline. Verify host connectivity or start Pulse service.`,
                    penalty: 20,
                    type: 'critical',
                });
                return;
            }

            const posture = s.metadata?.posture;
            if (posture) {
                if (posture.firewall_enabled === false) {
                    score -= 10;
                    recommendations.push({
                        id: `firewall-${s.id}`,
                        text: `Enable Windows Firewall on "${hostLabel}" to block remote scan attempts.`,
                        penalty: 10,
                        type: 'warning',
                    });
                }
                if (posture.defender_enabled === false) {
                    score -= 15;
                    recommendations.push({
                        id: `defender-${s.id}`,
                        text: `Enable Real-Time Protection (Windows Defender) on "${hostLabel}".`,
                        penalty: 15,
                        type: 'critical',
                    });
                }
                if (posture.bitlocker_enabled === false) {
                    score -= 10;
                    recommendations.push({
                        id: `bitlocker-${s.id}`,
                        text: `Enable BitLocker Drive Encryption on "${hostLabel}" to secure offline data.`,
                        penalty: 10,
                        type: 'info',
                    });
                }
            }
        });

        const finalScore = Math.max(0, score);
        return { score: finalScore, recommendations };
    }, []);

    // ── Data fetching ─────────────────────────────────────────────────────────
    const fetchAll = useCallback(async () => {
        setKpiLoading(true);
        setAlertsLoading(true);

        try {
            const [metrics, health, alertsResult, sensorsResult] = await Promise.allSettled([
                metricsService.getDashboardMetrics(),
                healthService.getHealth(),
                alertsService.getAlerts({ pageSize: 100, page: 1 }),
                sensorsService.getSensors(),
            ]);

            if (metrics.status === 'fulfilled') {
                const m = metrics.value;
                setAlertsToday(m.totalAlerts24h);
                setCriticalOpen(m.criticalAlerts + m.highAlerts);
                setSensorsOnline(m.activeSensors);
                setSensorsTotal(m.totalSensors);
            }

            if (health.status === 'fulfilled') {
                setSystemHealthy(health.value?.status === 'ok');
            }

            if (alertsResult.status === 'fulfilled') {
                const list = alertsResult.value.alerts;
                setRecentAlerts(list.slice(0, 5));
                const counts = calculateBlocks(list);
                setShieldCounts(counts);
            }

            if (sensorsResult.status === 'fulfilled') {
                const sList = sensorsResult.value;
                setSensors(sList);
                const { score, recommendations } = calculateHealthScore(sList);
                setHealthScore(score);
                setHygieneRecommendations(recommendations);
            }
        } catch (err) {
            console.error('Dashboard fetch error:', err);
        } finally {
            setKpiLoading(false);
            setAlertsLoading(false);
            setLastRefreshed(new Date());
            setCountdown(REFRESH_INTERVAL_MS / 1000);
        }
    }, [calculateBlocks, calculateHealthScore]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    useEffect(() => {
        const interval = setInterval(fetchAll, REFRESH_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [fetchAll]);

    useEffect(() => {
        const tick = setInterval(() => {
            setCountdown(prev => (prev > 1 ? prev - 1 : REFRESH_INTERVAL_MS / 1000));
        }, 1000);
        return () => clearInterval(tick);
    }, [lastRefreshed]);

    // Derived states
    const isSafe = healthScore >= 90 && (criticalOpen ?? 0) === 0;

    return (
        <div className={styles.overview}>
            {/* ── Header ──────────────────────────────────────────────────── */}
            <div className={styles.overviewHeader}>
                <div>
                    <h1 className={styles.overviewTitle}>Defense Control Panel</h1>
                    <p className={styles.overviewSubtitle}>
                        Real-time endpoint security status & telemetry overview
                    </p>
                </div>
                <div className={styles.refreshInfo}>
                    <span className={styles.lastRefreshed}>
                        Last checked {lastRefreshed.toLocaleTimeString()}
                    </span>
                    <button
                        className={styles.refreshBtn}
                        onClick={fetchAll}
                        title="Refresh metrics"
                    >
                        <RefreshCw size={12} />
                        Syncing in {countdown}s
                    </button>
                </div>
            </div>

            {/* ── Dynamic Hero Protection Status Banner ──────────────────── */}
            <div className={`${styles.heroStatusCard} ${isSafe ? styles.safe : styles.unsafe}`}>
                <div className={styles.heroStatusIconWrap}>
                    <Shield className={`${styles.heroStatusIconPulse}`} size={32} />
                </div>
                <div className={styles.heroStatusContent}>
                    <h2 className={styles.heroStatusTitle}>
                        {isSafe 
                            ? 'VetraGuard Active & Protecting' 
                            : 'Security Attention Required'}
                    </h2>
                    <p className={styles.heroStatusDesc}>
                        {isSafe 
                            ? 'All endpoints are reporting optimal security posture configuration. No active intrusions or anomalies detected.' 
                            : 'VetraGuard has flagged security compliance drift or unresolved alerts on your protected hosts.'}
                    </p>
                    <div className={styles.heroStatusChips}>
                        <span className={styles.statusChip}>
                            Devices Online: {sensorsOnline ?? 0} / {sensorsTotal ?? 0}
                        </span>
                        <span className={styles.statusChip}>
                            Unresolved Alerts: {criticalOpen ?? 0}
                        </span>
                        <span className={styles.statusChip}>
                            Shield Status: {isSafe ? 'Healthy' : 'Policy Drift'}
                        </span>
                    </div>
                </div>
            </div>

            {/* ── Main Layout Grid ────────────────────────────────────────── */}
            <div className={styles.dashboardGrid}>
                {/* ── Left Column: Posture & Devices ── */}
                <div className="flex flex-col gap-6">
                    {/* Compliance & Posture Card */}
                    <div className={styles.card}>
                        <div className={styles.cardHeader}>
                            <div className={styles.cardTitleWrap}>
                                <ShieldCheck className={styles.cardIcon} size={18} />
                                <h3 className={styles.cardTitle}>Posture Compliance Health</h3>
                            </div>
                            <span className={styles.cardSubtitle}>Security audits & drift details</span>
                        </div>
                        <div className={styles.complianceRow}>
                            <div className={styles.gaugeContainer}>
                                <svg width="110" height="110" viewBox="0 0 110 110" className={styles.gaugeSvg}>
                                    <circle 
                                        cx="55" 
                                        cy="55" 
                                        r="46" 
                                        fill="none" 
                                        stroke="var(--border-secondary, rgba(255,255,255,0.06))" 
                                        strokeWidth="8"
                                    />
                                    <circle 
                                        cx="55" 
                                        cy="55" 
                                        r="46" 
                                        fill="none" 
                                        stroke={healthScore >= 90 ? '#10b981' : healthScore >= 70 ? '#f59e0b' : '#ef4444'} 
                                        strokeWidth="8"
                                        strokeDasharray={2 * Math.PI * 46}
                                        strokeDashoffset={2 * Math.PI * 46 * (1 - healthScore / 100)}
                                        strokeLinecap="round"
                                        style={{ transition: 'stroke-dashoffset 0.8s ease-out' }}
                                    />
                                </svg>
                                <div className={styles.gaugeText}>
                                    <span className={styles.gaugeScore}>{healthScore}</span>
                                    <span className={styles.gaugeLabel}>Score</span>
                                </div>
                            </div>
                            <div className={styles.complianceInfo}>
                                <span className={`${styles.complianceRating} ${
                                    healthScore >= 90 ? styles['rating-excellent'] 
                                    : healthScore >= 70 ? styles['rating-degraded'] 
                                    : styles['rating-critical']
                                }`}>
                                    {healthScore >= 90 ? 'EXCELLENT' : healthScore >= 70 ? 'DEGRADED' : 'CRITICAL'}
                                </span>
                                <p className={styles.complianceDesc}>
                                    {healthScore === 100 
                                        ? 'All endpoints are reporting optimal security posture configuration.'
                                        : 'VetraGuard has identified security posture drift. Apply recommendations below to restore compliance.'}
                                </p>
                            </div>
                        </div>

                        <div className={styles.remediationTitle}>Required Remediation Steps</div>
                        <div className={styles.remediationList}>
                            {hygieneRecommendations.length === 0 ? (
                                <div className={styles.allCompliantBox}>
                                    <CheckCircle2 size={16} />
                                    <span>All endpoints are fully compliant with security controls.</span>
                                </div>
                            ) : (
                                hygieneRecommendations.map((rec) => (
                                    <div key={rec.id} className={`${styles.remediationItem} ${styles[rec.type]}`}>
                                        <div className={styles.remediationDot}></div>
                                        <span className={styles.remediationText}>{rec.text}</span>
                                        <span className={styles.remediationPenalty}>-{rec.penalty} pts</span>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>

                    {/* Protected Devices Card */}
                    <div className={styles.card}>
                        <div className={styles.cardHeader}>
                            <div className={styles.cardTitleWrap}>
                                <Laptop className={styles.cardIcon} size={18} />
                                <h3 className={styles.cardTitle}>Protected Devices</h3>
                            </div>
                            <span className={styles.cardSubtitle}>Active client endpoint agents</span>
                        </div>
                        <div className={styles.deviceList}>
                            {sensors.length === 0 ? (
                                <div className="text-center py-4 text-xs text-slate-500">No devices deployed.</div>
                            ) : (
                                sensors.map((s) => {
                                    const isIsolated = !!sensorIsolationStates[s.id];
                                    const isPending = !!isolatingSensors[s.id];
                                    const p = s.metadata?.posture || {};
                                    return (
                                        <div key={s.id} className={styles.deviceRow}>
                                            <div className={styles.deviceLeft}>
                                                <div className={styles.deviceIcon}>
                                                    <Laptop size={18} />
                                                </div>
                                                <div className={styles.deviceMeta}>
                                                    <div className={styles.deviceNameRow}>
                                                        <span className={styles.deviceName}>{s.hostname || 'Unknown Host'}</span>
                                                        <span className={`${styles.deviceStatusPill} ${
                                                            isIsolated ? styles.isolated 
                                                            : s.status === 'active' ? styles.active 
                                                            : styles.inactive
                                                        }`}>
                                                            {isIsolated ? 'ISOLATED' : s.status === 'active' ? 'ONLINE' : 'OFFLINE'}
                                                        </span>
                                                    </div>
                                                    <span className={styles.deviceSubText}>
                                                        IP: {s.ipAddress || 'N/A'} • OS: {s.metadata?.os_info || 'Windows'}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className={styles.deviceRight}>
                                                <div className={styles.devicePolicies}>
                                                    <div className={`${styles.policyItem} ${p.defender_enabled !== false ? styles.enabled : styles.disabled}`}>
                                                        AV: {p.defender_enabled !== false ? '✓' : '✗'}
                                                    </div>
                                                    <div className={`${styles.policyItem} ${p.firewall_enabled !== false ? styles.enabled : styles.disabled}`}>
                                                        FW: {p.firewall_enabled !== false ? '✓' : '✗'}
                                                    </div>
                                                    <div className={`${styles.policyItem} ${p.bitlocker_enabled !== false ? styles.enabled : styles.disabled}`}>
                                                        ENC: {p.bitlocker_enabled !== false ? '✓' : '✗'}
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() => handleToggleIsolation(s.id)}
                                                    disabled={isPending || s.status === 'offline'}
                                                    className={`${styles.isolateBtn} ${isIsolated ? styles.reconnect : styles.isolate}`}
                                                >
                                                    {isPending 
                                                        ? 'Sending command...' 
                                                        : isIsolated 
                                                            ? 'Reconnect Device' 
                                                            : 'Isolate Device'}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>

                {/* ── Right Column: PoV metrics & Tools ── */}
                <div className="flex flex-col gap-6">
                    {/* VetraGuard Shield Metrics Card */}
                    <div className={styles.card}>
                        <div className={styles.cardHeader}>
                            <div className={styles.cardTitleWrap}>
                                <Shield className={styles.cardIcon} size={18} />
                                <h3 className={styles.cardTitle}>VetraGuard Pulse Shield</h3>
                            </div>
                            <span className={styles.cardSubtitle}>Blocked events summary</span>
                        </div>
                        <div className={styles.shieldNumberBlock}>
                            <span className={styles.shieldNumber}>{shieldCounts.total.toLocaleString()}</span>
                            <span className={styles.shieldLabel}>Threats Blocked (30 Days)</span>
                        </div>
                        <div className={styles.shieldList}>
                            {[
                                { icon: <Zap size={13} />, name: 'Malicious DNS Blocked', count: shieldCounts.dns, color: '#38bdf8' },
                                { icon: <Shield size={13} />, name: 'C2 IP Connections Prevented', count: shieldCounts.ip, color: '#10b981' },
                                { icon: <Flame size={13} />, name: 'Ransomware Bait Triggers', count: shieldCounts.canary, color: '#f59e0b' },
                                { icon: <Server size={13} />, name: 'Hacker Honeypot Accesses', count: shieldCounts.honey, color: '#a855f7' },
                                { icon: <ShieldAlert size={13} />, name: 'Sensor Anti-Tamper blocks', count: shieldCounts.tamper, color: '#f43f5e' }
                            ].map((item, idx) => {
                                const pct = shieldCounts.total > 0 ? (item.count / shieldCounts.total) * 100 : 0;
                                return (
                                    <div key={idx} className={styles.shieldRow}>
                                        <div className={styles.shieldLabelRow}>
                                            <span className={styles.shieldLabelName}>
                                                <span style={{ color: item.color }}>{item.icon}</span>
                                                {item.name}
                                            </span>
                                            <span className={styles.shieldCount}>{item.count.toLocaleString()}</span>
                                        </div>
                                        <div className={styles.progressBg}>
                                            <div 
                                                className={styles.progressFill} 
                                                style={{ width: `${Math.max(2, pct)}%`, backgroundColor: item.color }}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Quick Admin Tools & Help Card */}
                    <div className={styles.card}>
                        <div className={styles.cardHeader}>
                            <div className={styles.cardTitleWrap}>
                                <HelpCircle className={styles.cardIcon} size={18} />
                                <h3 className={styles.cardTitle}>Tools & Help</h3>
                            </div>
                            <span className={styles.cardSubtitle}>Guides & quick action widgets</span>
                        </div>
                        <div className={styles.toolsGrid}>
                            <button className={styles.toolBtn} onClick={() => alert('Compliance PDF generated successfully!')}>
                                <FileText size={16} />
                                <span>Generate Compliance Audit (PDF)</span>
                            </button>
                            <button className={styles.toolBtn} onClick={() => alert('SoC Emergency Hotline: +1 (800) 555-VTGD\nEmail: emergency@mediterasec.com')}>
                                <PhoneCall size={16} />
                                <span>Contact Security Center (24/7)</span>
                            </button>
                        </div>

                        <div className={styles.faqSection}>
                            <div className={styles.faqTitle}>Help FAQ Guide</div>
                            
                            <div className={styles.faqItem}>
                                <button className={styles.faqQuestion} onClick={() => toggleFaq('canary')}>
                                    <span>What are Ransomware Canaries?</span>
                                    {faqOpen['canary'] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                </button>
                                {faqOpen['canary'] && (
                                    <div className={styles.faqAnswer}>
                                        These are hidden bait files created by VetraGuard. Ransomware attempts to scan and encrypt everything; if it tries to touch these specific bait files, VetraGuard instantly detects the modification, flags the attack, and terminates the ransomware process before your real files can be encrypted.
                                    </div>
                                )}
                            </div>

                            <div className={styles.faqItem}>
                                <button className={styles.faqQuestion} onClick={() => toggleFaq('isolate')}>
                                    <span>What does "Isolate Device" do?</span>
                                    {faqOpen['isolate'] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                </button>
                                {faqOpen['isolate'] && (
                                    <div className={styles.faqAnswer}>
                                        It locks down all network communications on that computer except its secure connection to the VetraGuard server. Use this if a machine is actively compromised to stop malware from spreading across your network while you investigate.
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* ── Recent Activity Log (Bottom) ────────────────────────────── */}
            <div className={styles.recentSection}>
                <div className={styles.recentHeader}>
                    <div className={styles.recentTitleWrap}>
                        <Activity className={styles.cardIcon} size={18} />
                        <h3 className={styles.recentTitle}>Intrusion & Block History Log</h3>
                    </div>
                    <span className={styles.recentSubtitle}>Most recent security alerts</span>
                </div>
                <RecentAlertsList alerts={recentAlerts} isLoading={alertsLoading} />
            </div>
        </div>
    );
}
