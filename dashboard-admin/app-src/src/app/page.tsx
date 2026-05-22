// @ts-nocheck
'use client';

import { useState, useEffect, useCallback } from 'react';
import { AlertTriangle, Radio, ShieldCheck, ShieldOff, RefreshCw } from 'lucide-react';
import KpiCard from '@/components/dashboard/KpiCard';
import RecentAlertsList from '@/components/dashboard/RecentAlertsList';
import { metricsService, alertsService, healthService } from '@/lib/api-services';
import styles from './page.module.css';

const REFRESH_INTERVAL_MS = 20_000; // 20 seconds

export default function DashboardPage() {
    // ── KPI state ────────────────────────────────────────────────────────────
    const [alertsToday, setAlertsToday]         = useState<number | null>(null);
    const [criticalOpen, setCriticalOpen]        = useState<number | null>(null);
    const [sensorsOnline, setSensorsOnline]      = useState<number | null>(null);
    const [sensorsTotal, setSensorsTotal]        = useState<number | null>(null);
    const [systemHealthy, setSystemHealthy]      = useState<boolean | null>(null);

    // ── Recent alerts state ───────────────────────────────────────────────────
    const [recentAlerts, setRecentAlerts]        = useState<any[]>([]);
    const [alertsLoading, setAlertsLoading]      = useState(true);
    const [kpiLoading, setKpiLoading]            = useState(true);

    // ── Refresh tracking ─────────────────────────────────────────────────────
    const [lastRefreshed, setLastRefreshed]      = useState<Date>(new Date());
    const [countdown, setCountdown]              = useState(REFRESH_INTERVAL_MS / 1000);

    // ── Data fetching ─────────────────────────────────────────────────────────
    const fetchAll = useCallback(async () => {
        setKpiLoading(true);
        setAlertsLoading(true);

        try {
            const [metrics, health, alertsResult] = await Promise.allSettled([
                metricsService.getDashboardMetrics(),
                healthService.getHealth(),
                alertsService.getAlerts({ pageSize: 5, page: 1 }),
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
                setRecentAlerts(alertsResult.value.alerts.slice(0, 5));
            }
        } catch (err) {
            console.error('Dashboard fetch error:', err);
        } finally {
            setKpiLoading(false);
            setAlertsLoading(false);
            setLastRefreshed(new Date());
            setCountdown(REFRESH_INTERVAL_MS / 1000);
        }
    }, []);

    // Initial load
    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    // Auto-refresh every 20 seconds
    useEffect(() => {
        const interval = setInterval(fetchAll, REFRESH_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [fetchAll]);

    // Countdown ticker
    useEffect(() => {
        const tick = setInterval(() => {
            setCountdown(prev => (prev > 1 ? prev - 1 : REFRESH_INTERVAL_MS / 1000));
        }, 1000);
        return () => clearInterval(tick);
    }, [lastRefreshed]);

    // ── Derived status signals ────────────────────────────────────────────────
    const sensorsStatus =
        sensorsOnline === null ? 'neutral'
        : sensorsOnline === sensorsTotal ? 'ok'
        : sensorsOnline === 0 ? 'critical'
        : 'warning';

    const alertsStatus =
        alertsToday === null ? 'neutral'
        : alertsToday === 0 ? 'ok'
        : alertsToday > 10 ? 'critical'
        : 'warning';

    const criticalStatus =
        criticalOpen === null ? 'neutral'
        : criticalOpen === 0 ? 'ok'
        : 'critical';

    const healthStatus =
        systemHealthy === null ? 'neutral'
        : systemHealthy ? 'ok'
        : 'critical';

    return (
        <div className={styles.overview}>
            {/* ── Header ──────────────────────────────────────────────────── */}
            <div className={styles.overviewHeader}>
                <div>
                    <h1 className={styles.overviewTitle}>Security Overview</h1>
                    <p className={styles.overviewSubtitle}>
                        Your system's current security status at a glance
                    </p>
                </div>
                <div className={styles.refreshInfo}>
                    <span className={styles.lastRefreshed}>
                        Last updated {lastRefreshed.toLocaleTimeString()}
                    </span>
                    <button
                        className={styles.refreshBtn}
                        onClick={fetchAll}
                        title="Refresh now"
                    >
                        <RefreshCw size={14} />
                        Refreshing in {countdown}s
                    </button>
                </div>
            </div>

            {/* ── KPI Cards ────────────────────────────────────────────────── */}
            <div className={styles.statusBar}>
                <KpiCard
                    icon={<AlertTriangle size={22} />}
                    value={alertsToday ?? '—'}
                    label="Alerts Today"
                    subLabel="Security events in the last 24 hours"
                    status={alertsStatus}
                    isLoading={kpiLoading}
                />
                <KpiCard
                    icon={<ShieldOff size={22} />}
                    value={criticalOpen ?? '—'}
                    label="Critical / Unresolved"
                    subLabel="High-priority alerts needing attention"
                    status={criticalStatus}
                    isLoading={kpiLoading}
                />
                <KpiCard
                    icon={<Radio size={22} />}
                    value={sensorsOnline !== null && sensorsTotal !== null
                        ? `${sensorsOnline} / ${sensorsTotal}`
                        : '—'}
                    label="Sensors Online"
                    subLabel={sensorsOnline === sensorsTotal ? 'All sensors reporting' : 'Some sensors offline'}
                    status={sensorsStatus}
                    isLoading={kpiLoading}
                />
                <KpiCard
                    icon={<ShieldCheck size={22} />}
                    value={sensorsOnline === null || sensorsTotal === null ? '—' : (sensorsOnline === sensorsTotal ? 'Healthy' : 'Degraded')}
                    label="Sensors Health"
                    subLabel={sensorsOnline === sensorsTotal ? 'All sensors reporting' : 'Some sensors offline'}
                    status={sensorsStatus}
                    isLoading={kpiLoading}
                />
            </div>

            {/* ── Recent Alerts ────────────────────────────────────────────── */}
            <div className={styles.recentSection}>
                <div className={styles.sectionHeader}>
                    <h2 className={styles.sectionTitle}>Recent Activity</h2>
                    <p className={styles.sectionSubtitle}>
                        The 5 most recent security alerts — click any row to view all alerts
                    </p>
                </div>
                <RecentAlertsList alerts={recentAlerts} isLoading={alertsLoading} />
            </div>
        </div>
    );
}
