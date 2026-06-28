// @ts-nocheck
'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { 
    AlertTriangle, 
    Radio, 
    ShieldCheck, 
    ShieldAlert, 
    MoreVertical, 
    Activity, 
    Flame, 
    Clock, 
    Check, 
    ChevronDown, 
    Server, 
    Zap, 
    Cpu, 
    Database, 
    Monitor,
    Shield,
    ArrowUpRight,
    MapPin,
    AlertOctagon,
    Plus,
    X,
    RefreshCw,
    TrendingDown,
    TrendingUp,
    HelpCircle,
    Info
} from 'lucide-react';

import Badge from '@/components/ui/Badge';
import { metricsService, alertsService, healthService, sensorsService } from '@/lib/api-services';
import { useTranslation } from '@/i18n/provider';
import styles from './page.module.css';
import OnboardingWizard from '@/components/dashboard/OnboardingWizard';

const REFRESH_INTERVAL_SEC = 30;

// RFC 1918 Private IP checks
function isPrivateIp(ip: string): boolean {
    if (!ip) return true;
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return false;
    
    // 10.0.0.0 – 10.255.255.255
    if (parts[0] === 10) return true;
    
    // 172.16.0.0 – 172.31.255.255
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    
    // 192.168.0.0 – 192.168.255.255
    if (parts[0] === 192 && parts[1] === 168) return true;
    
    // Loopback
    if (parts[0] === 127) return true;
    
    return false;
}

// UI/UX Duration Formatter
function formatDuration(ms: number, t: any): string {
    if (ms <= 0 || isNaN(ms)) return t('common.minute_plural', { count: 0 });
    const secs = Math.floor(ms / 1000);
    const mins = Math.floor(secs / 60);
    const hours = Math.floor(mins / 60);
    const days = Math.floor(hours / 24);
    
    if (days > 0) {
        const remainingHours = hours % 24;
        if (remainingHours > 0) {
            const daysPart = t(days > 1 ? 'common.day_plural' : 'common.day', { count: days });
            const hoursPart = t(remainingHours > 1 ? 'common.hour_plural' : 'common.hour', { count: remainingHours });
            return `${daysPart} ${t('common.and')} ${hoursPart}`;
        } else {
            return t(days > 1 ? 'common.day_plural' : 'common.day', { count: days });
        }
    }
    if (hours > 0) {
        const remainingMins = mins % 60;
        if (remainingMins > 0) {
            const hoursPart = t(hours > 1 ? 'common.hour_plural' : 'common.hour', { count: hours });
            const minsPart = t(remainingMins > 1 ? 'common.minute_plural' : 'common.minute', { count: remainingMins });
            return `${hoursPart} ${t('common.and')} ${minsPart}`;
        } else {
            return t(hours > 1 ? 'common.hour_plural' : 'common.hour', { count: hours });
        }
    }
    return t(mins !== 1 ? 'common.minute_plural' : 'common.minute', { count: mins });
}

export default function DashboardPage() {
    const { t } = useTranslation();
    // ── Global states ────────────────────────────────────────────────────────
    const [sensors, setSensors] = useState<any[]>([]);
    const [alerts, setAlerts] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [mounted, setMounted] = useState(false);
    
    // ── Global Time Controls ──────────────────────────────────────────────────
    // Options: Today, Last 24h, Last 7 days
    const [timeFilter, setTimeFilter] = useState<'today' | '24h' | '7d'>('24h');
    const [lastRefreshed, setLastRefreshed] = useState<number>(Date.now());
    const [secondsAgo, setSecondsAgo] = useState(0);

    useEffect(() => {
        setMounted(true);
    }, []);

    // ── Data Fetching ─────────────────────────────────────────────────────────
    const fetchData = useCallback(async () => {
        try {
            const [sensorsResult, alertsResult] = await Promise.allSettled([
                sensorsService.getSensors(),
                alertsService.getAlerts({ pageSize: 1000, page: 1 })
            ]);

            if (sensorsResult.status === 'fulfilled') {
                setSensors(sensorsResult.value);
            }
            if (alertsResult.status === 'fulfilled') {
                setAlerts(alertsResult.value.alerts || []);
            }
        } catch (err) {
            console.error('Error fetching dashboard data:', err);
        } finally {
            setIsLoading(false);
            setLastRefreshed(Date.now());
            setSecondsAgo(0);
        }
    }, []);

    // Initial fetch and automatic 30s refresh
    useEffect(() => {
        fetchData();
        const interval = setInterval(fetchData, REFRESH_INTERVAL_SEC * 1000);
        return () => clearInterval(interval);
    }, [fetchData]);

    // Refresh countdown tick (runs every second)
    useEffect(() => {
        const tick = setInterval(() => {
            setSecondsAgo(prev => prev + 1);
        }, 1000);
        return () => clearInterval(tick);
    }, []);

    // Force a manual refresh
    const handleManualRefresh = () => {
        setIsLoading(true);
        fetchData();
    };

    // ── Calculations Helper ───────────────────────────────────────────────────
    const now = new Date();
    
    // Get alerts matching the selected global time filter range
    const getFilteredAlerts = useCallback((filter: 'today' | '24h' | '7d') => {
        let cutoff = new Date();
        if (filter === 'today') {
            cutoff.setHours(0, 0, 0, 0); // Start of today (midnight)
        } else if (filter === '24h') {
            cutoff.setTime(now.getTime() - 24 * 60 * 60 * 1000);
        } else if (filter === '7d') {
            cutoff.setTime(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        }
        return alerts.filter(a => {
            const t = new Date(a.timestamp);
            return t >= cutoff && t <= now;
        });
    }, [alerts]);

    const activeAlerts = getFilteredAlerts(timeFilter);

    // 1. INCIDENT BANNER (CONDITIONAL)
    // Counts unacknowledged critical alerts (status: 'new' or 'needs_review', severity: 'critical')
    const unacknowledgedCritical = alerts.filter(a => 
        a.severity === 'critical' && 
        (a.status === 'new' || a.status === 'needs_review')
    );
    
    let oldestCriticalAgeStr = '';
    if (unacknowledgedCritical.length > 0) {
        const oldestAlert = unacknowledgedCritical.reduce((oldest, current) => {
            return new Date(current.timestamp) < new Date(oldest.timestamp) ? current : oldest;
        }, unacknowledgedCritical[0]);
        
        const diffMs = now.getTime() - new Date(oldestAlert.timestamp).getTime();
        oldestCriticalAgeStr = formatDuration(diffMs, t);
    }

    // 2. COMMAND STRIP KPIS (STAYS FIXED VS YESTERDAY BASELINES)
    // Sensors Online
    const onlineSensorsCount = sensors.filter(s => s.status === 'online').length;
    const totalSensorsCount = sensors.length;
    const offlineSensorsList = sensors.filter(s => s.status === 'offline');
    const offlineCount = offlineSensorsList.length;
    
    let longestOfflineStr = 'N/A';
    if (offlineCount > 0) {
        const longestOfflineMs = Math.max(...offlineSensorsList.map(s => {
            const hbTime = new Date(s.lastHeartbeat).getTime();
            return hbTime > 0 ? now.getTime() - hbTime : 0;
        }));
        longestOfflineStr = longestOfflineMs > 0 ? formatDuration(longestOfflineMs, t) : 'N/A';
    }

    // Alerts Today (vs Yesterday)
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
    
    const alertsTodayCount = alerts.filter(a => new Date(a.timestamp) >= startOfToday).length;
    const alertsYesterdayCount = alerts.filter(a => 
        new Date(a.timestamp) >= startOfYesterday && 
        new Date(a.timestamp) < startOfToday
    ).length;
    
    let alertsPercentChangeStr = '0%';
    let alertsTrendingUp = true;
    if (alertsYesterdayCount > 0) {
        const pct = ((alertsTodayCount - alertsYesterdayCount) / alertsYesterdayCount) * 100;
        alertsPercentChangeStr = `${pct > 0 ? '+' : ''}${pct.toFixed(0)}%`;
        alertsTrendingUp = pct >= 0;
    } else {
        alertsPercentChangeStr = alertsTodayCount > 0 ? `+${alertsTodayCount * 100}%` : '0%';
        alertsTrendingUp = alertsTodayCount > 0;
    }

    // Critical Unresolved (Severity: critical, Status != resolved/dismissed)
    const criticalUnresolvedCount = alerts.filter(a => 
        a.severity === 'critical' && 
        a.status !== 'resolved' && 
        a.status !== 'dismissed'
    ).length;

    // Avg Response Time (Trend direction - improving is down, worsening is up)
    const resolvedAlerts = alerts.filter(a => (a.status === 'resolved' || a.status === 'dismissed') && a.resolvedAt);
    let totalResponseMs = 0;
    let resolvedCount = 0;
    resolvedAlerts.forEach(a => {
        const start = new Date(a.timestamp).getTime();
        const end = new Date(a.resolvedAt || a.dismissedAt || a.timestamp).getTime();
        if (end >= start) {
            totalResponseMs += (end - start);
            resolvedCount++;
        }
    });
    
    const avgResponseMs = resolvedCount > 0 ? totalResponseMs / resolvedCount : 0;
    const avgResponseStr = avgResponseMs > 0 ? formatDuration(avgResponseMs, t) : t('common.minute_plural', { count: 0 });

    // Yesterday's average response time for trend
    const resolvedYesterday = resolvedAlerts.filter(a => {
        const resolvedDate = new Date(a.resolvedAt || a.dismissedAt || a.timestamp);
        return resolvedDate >= startOfYesterday && resolvedDate < startOfToday;
    });
    let yesterdayResponseMs = 0;
    let yesterdayResolvedCount = 0;
    resolvedYesterday.forEach(a => {
        const start = new Date(a.timestamp).getTime();
        const end = new Date(a.resolvedAt || a.dismissedAt || a.timestamp).getTime();
        if (end >= start) {
            yesterdayResponseMs += (end - start);
            yesterdayResolvedCount++;
        }
    });
    const avgResponseYesterdayMs = yesterdayResolvedCount > 0 ? yesterdayResponseMs / yesterdayResolvedCount : 0;
    const rtImproving = avgResponseMs < avgResponseYesterdayMs;

    // Coverage Score
    const coverageScore = totalSensorsCount > 0 ? Math.round((onlineSensorsCount / totalSensorsCount) * 100) : 100;
    const offlineSensors = sensors.filter(s => s.status !== 'online');
    const blindSpotsStr = offlineSensors.length > 0 
        ? t('dashboard.offlineNodes', { 
            count: offlineSensors.length, 
            nodes: `${offlineSensors.map(s => s.hostname).slice(0, 2).join(', ')}${offlineSensors.length > 2 ? '...' : ''}` 
          }) 
        : t('dashboard.noBlindSpots');

    // 3. OPERATIONAL INTELLIGENCE (LEFT COLUMN)
    // Alert Velocity: Alerts count per hour
    const getAlertVelocityData = () => {
        const intervals = timeFilter === '7d' 
            ? [
                t('dashboard.dayMinus', { count: 6 }),
                t('dashboard.dayMinus', { count: 5 }),
                t('dashboard.dayMinus', { count: 4 }),
                t('dashboard.dayMinus', { count: 3 }),
                t('dashboard.dayMinus', { count: 2 }),
                t('dashboard.yesterday'),
                t('dashboard.filterToday')
              ]
            : ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'];
        
        // Calculate dynamic baseline based on historical active alerts
        const totalAlertsCount = activeAlerts.length;
        const averagePerInterval = intervals.length > 0 ? totalAlertsCount / intervals.length : 0;
        
        // Set up baseline normal band around the average rate
        const normalMin = Math.max(0, Math.round(averagePerInterval * 0.5));
        const normalMax = Math.max(2, Math.round(averagePerInterval * 1.5));

        return intervals.map((time, idx) => {
            // Count actual alerts falling in this interval
            let actualCount = 0;
            let startRange = new Date();
            let endRange = new Date();

            if (timeFilter === '7d') {
                startRange.setDate(now.getDate() - (6 - idx));
                startRange.setHours(0, 0, 0, 0);
                endRange.setDate(now.getDate() - (6 - idx));
                endRange.setHours(23, 59, 59, 999);
            } else {
                // Approximate 2-hour slots
                const hourStr = time.split(':')[0];
                startRange.setHours(parseInt(hourStr, 10), 0, 0, 0);
                endRange.setHours(parseInt(hourStr, 10) + 1, 59, 59, 999);
            }

            actualCount = alerts.filter(a => {
                const timestampVal = new Date(a.timestamp);
                return timestampVal >= startRange && timestampVal <= endRange;
            }).length;

            return {
                time,
                actual: actualCount,
                normalMin,
                normalMax,
                normalRange: [normalMin, normalMax]
            };
        });
    };
    
    const velocityData = getAlertVelocityData();

    // Find anomalous spikes (where actual exceeds normalMax)
    const anomalyPoint = velocityData.find(d => d.actual > d.normalMax);
    const anomalyLabel = anomalyPoint ? t('dashboard.anomalySpike', { time: anomalyPoint.time }) : '';

    // Top Threat Categories
    const getTopThreatCategories = () => {
        const categoriesMap: Record<string, { count: number; yesterdayCount: number }> = {};
        
        activeAlerts.forEach(a => {
            const rule = a.ruleName || 'Unknown Threat';
            if (!categoriesMap[rule]) {
                categoriesMap[rule] = { count: 0, yesterdayCount: 0 };
            }
            categoriesMap[rule].count++;
        });

        // Count yesterday's alerts to compare
        const yesterdayAlerts = alerts.filter(a => {
            const t = new Date(a.timestamp);
            return t >= startOfYesterday && t < startOfToday;
        });

        yesterdayAlerts.forEach(a => {
            const rule = a.ruleName || 'Unknown Threat';
            if (categoriesMap[rule]) {
                categoriesMap[rule].yesterdayCount++;
            }
        });
        
        const sorted = Object.entries(categoriesMap)
            .map(([name, item]) => {
                let pct = 0;
                if (item.yesterdayCount > 0) {
                    pct = Math.round(((item.count - item.yesterdayCount) / item.yesterdayCount) * 100);
                } else {
                    pct = item.count > 0 ? 100 : 0;
                }
                return { name, count: item.count, pct };
            })
            .sort((a, b) => b.count - a.count);

        return sorted;
    };

    const topThreatCategories = getTopThreatCategories();

    // Top Source IPs
    const getTopSourceIps = () => {
        const ipCounts: Record<string, { count: number; country: string; sensors: Set<string>; lastSeen: Date; firstSeen: Date }> = {};
        
        activeAlerts.forEach(a => {
            const ip = a.matchedEvent?.sourceIp || '10.0.4.82';
            const country = a.sourceCountry || (isPrivateIp(ip) ? t('dashboard.internal') : t('dashboard.external'));
            const sensor = sensors.find(s => s.id === a.sensorId)?.hostname || `Sensor-${a.sensorId}`;
            const tVal = new Date(a.timestamp);
            
            if (!ipCounts[ip]) {
                ipCounts[ip] = {
                    count: 1,
                    country,
                    sensors: new Set([sensor]),
                    firstSeen: tVal,
                    lastSeen: tVal
                };
            } else {
                ipCounts[ip].count += 1;
                ipCounts[ip].sensors.add(sensor);
                if (tVal > ipCounts[ip].lastSeen) ipCounts[ip].lastSeen = tVal;
                if (tVal < ipCounts[ip].firstSeen) ipCounts[ip].firstSeen = tVal;
            }
        });

        return Object.entries(ipCounts)
            .map(([ip, item]) => ({
                ip,
                country: item.country,
                count: item.count,
                sensors: Array.from(item.sensors).join(', '),
                firstSeen: item.firstSeen.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                lastSeen: item.lastSeen.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5);
    };

    const topSourceIps = getTopSourceIps();

    // 4. RESPONSE HEALTH (RIGHT COLUMN)
    // Alert Backlog Breakdown
    const backlogNew = alerts.filter(a => a.status === 'new').length;
    const backlogInvestigating = alerts.filter(a => a.status === 'investigating' || a.status === 'needs_review').length;
    const backlogResolved = alerts.filter(a => (a.status === 'resolved' || a.status === 'dismissed') && new Date(a.timestamp) >= startOfToday).length;
    const backlogFalsePositives = alerts.filter(a => a.status === 'dismissed' && new Date(a.timestamp) >= startOfToday).length;

    const backlogTotal = backlogNew + backlogInvestigating;

    // Oldest unreviewed alert in backlog
    const unreviewedAlerts = alerts.filter(a => a.status === 'new' || a.status === 'needs_review');
    let oldestUnreviewedStr = 'N/A';
    if (unreviewedAlerts.length > 0) {
        const oldestAlert = unreviewedAlerts.reduce((oldest, current) => {
            return new Date(current.timestamp) < new Date(oldest.timestamp) ? current : oldest;
        }, unreviewedAlerts[0]);
        oldestUnreviewedStr = formatDuration(now.getTime() - new Date(oldestAlert.timestamp).getTime(), t);
    }

    // Response time trend (last 7 days averages)
    const getResponseTrendData = () => {
        const trend = [];
        for (let i = 6; i >= 0; i--) {
            const dayStart = new Date(startOfToday.getTime() - i * 24 * 60 * 60 * 1000);
            const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

            const dayResolved = resolvedAlerts.filter(a => {
                const resolvedDate = new Date(a.resolvedAt || a.dismissedAt || a.timestamp);
                return resolvedDate >= dayStart && resolvedDate < dayEnd;
            });

            let dayMs = 0;
            let count = 0;
            dayResolved.forEach(a => {
                const start = new Date(a.timestamp).getTime();
                const end = new Date(a.resolvedAt || a.dismissedAt || a.timestamp).getTime();
                if (end >= start) {
                    dayMs += (end - start);
                    count++;
                }
            });

            // Convert to minutes
            const val = count > 0 ? Math.round(dayMs / (count * 60000)) : 0;
            trend.push({ day: dayStart.toLocaleDateString([], { weekday: 'short' }), val });
        }
        return trend;
    };

    const responseTimeTrendData = getResponseTrendData();

    // 5. BOTTOM STRIP METRICS (DYNAMIC CALCULATION)
    // Peak hour
    const getPeakHour = () => {
        const hourlyCounts = Array(24).fill(0);
        alerts.filter(a => new Date(a.timestamp) >= startOfToday).forEach(a => {
            const h = new Date(a.timestamp).getHours();
            hourlyCounts[h]++;
        });
        const maxVal = Math.max(...hourlyCounts);
        const peakH = hourlyCounts.indexOf(maxVal);
        if (maxVal === 0) return t('dashboard.noAlertsToday');
        return `${String(peakH).padStart(2, '0')}:00 - ${String(peakH + 1).padStart(2, '0')}:00 (${t(maxVal !== 1 ? 'dashboard.alertCount_plural' : 'dashboard.alertCount', { count: maxVal })})`;
    };
    
    // Busiest Sensor
    const getBusiestSensor = () => {
        const counts: Record<string, number> = {};
        alerts.filter(a => new Date(a.timestamp) >= startOfToday).forEach(a => {
            const name = sensors.find(s => s.id === a.sensorId)?.hostname || `Sensor-${a.sensorId}`;
            counts[name] = (counts[name] || 0) + 1;
        });
        const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
        if (sorted.length === 0) return t('dashboard.noSensorsBusy');
        return `${sorted[0][0]} (${t(sorted[0][1] !== 1 ? 'dashboard.alertCount_plural' : 'dashboard.alertCount', { count: sorted[0][1] })})`;
    };

    // FP rate weekly
    const getFpRateWeekly = () => {
        const startOfWeek = new Date(startOfToday.getTime() - 7 * 24 * 60 * 60 * 1000);
        const weeklyResolved = resolvedAlerts.filter(a => {
            const resolvedDate = new Date(a.resolvedAt || a.dismissedAt || a.timestamp);
            return resolvedDate >= startOfWeek;
        });
        const fps = weeklyResolved.filter(a => a.status === 'dismissed').length;
        if (weeklyResolved.length === 0) return t('dashboard.fpRateEmpty');
        return t('dashboard.fpRateWeekly', { pct: ((fps / weeklyResolved.length) * 100).toFixed(1) });
    };

    const peakActivityHour = getPeakHour();
    const busiestSensor = getBusiestSensor();
    const mostCommonThreat = topThreatCategories.length > 0 
        ? `${topThreatCategories[0].name} (${t(topThreatCategories[0].count !== 1 ? 'dashboard.threatHits_plural' : 'dashboard.threatHits', { count: topThreatCategories[0].count })})` 
        : t('dashboard.commonThreatEmpty');
    const falsePositiveRateWeekly = getFpRateWeekly();

    return (
        <div className={styles.dashboardContainer}>
            {mounted && !isLoading && sensors.length === 0 && (
                <OnboardingWizard onComplete={fetchData} />
            )}
            {/* 1. Incident Banner (Conditional) */}
            {unacknowledgedCritical.length > 0 && (
                <div className={styles.incidentBanner}>
                    <div className={styles.incidentBannerContent}>
                        <AlertOctagon size={16} className={styles.bannerIcon} />
                        <span>
                            <strong>{unacknowledgedCritical.length} </strong>
                            {t(unacknowledgedCritical.length > 1 ? 'dashboard.bannerAlert_plural' : 'dashboard.bannerAlert', { age: oldestCriticalAgeStr })}
                        </span>
                    </div>
                    <Link href="/alerts?severity=critical&status=new" className={styles.bannerCta}>
                        {t('dashboard.reviewNow')} <ArrowUpRight size={14} />
                    </Link>
                </div>
            )}

            {/* 2. Header and Global Controls */}
            <div className={styles.dashboardHeader}>
                <div>
                    <h1 className={styles.dashboardTitle}>{t('dashboard.titleCommand')}</h1>
                    <p className={styles.dashboardSubtitle}>{t('dashboard.subtitleCommand')}</p>
                </div>
                
                <div className={styles.globalControls}>
                    <div className={styles.refreshIndicator}>
                        <Clock size={13} />
                        <span>{t('dashboard.lastRefreshed', { seconds: secondsAgo })}</span>
                        <button className={styles.refreshBtn} onClick={handleManualRefresh} disabled={isLoading}>
                            <RefreshCw size={12} className={isLoading ? styles.spinning : ''} />
                        </button>
                    </div>

                    <div className={styles.timeFilterGroup}>
                        {(['today', '24h', '7d'] as const).map(option => (
                            <button
                                key={option}
                                className={`${styles.filterBtn} ${timeFilter === option ? styles.filterBtnActive : ''}`}
                                onClick={() => setTimeFilter(option)}
                            >
                                {option === 'today' ? t('dashboard.filterToday') : option === '24h' ? t('dashboard.filter24h') : t('dashboard.filter7d')}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Note about Global Filter Coverage */}
            <div className={styles.scopeNotice}>
                <Info size={12} />
                <span>
                    {t('dashboard.scopeNotice', {
                        range: timeFilter === 'today' 
                            ? t('dashboard.filterToday') 
                            : timeFilter === '24h' 
                                ? t('dashboard.filter24h') 
                                : t('dashboard.filter7d')
                    })}
                </span>
            </div>

            {/* 3. Command Strip — 5 KPIs in a row */}
            <div className={styles.commandStrip}>
                {/* KPI 1: Sensors Online */}
                <div className={styles.kpiCard}>
                    <div className={styles.kpiHeader}>
                        <span className={styles.kpiLabel}>{t('dashboard.onlineSensors')}</span>
                        <Radio size={16} className={styles.kpiIcon} />
                    </div>
                    <div className={styles.kpiValue}>
                        {onlineSensorsCount} <span className={styles.kpiTotal}>/ {totalSensorsCount}</span>
                    </div>
                    <div className={styles.kpiComparison}>
                        <span className={styles.offlineAlert}>
                            {t('dashboard.offlineStatus', { count: offlineCount, duration: longestOfflineStr })}
                        </span>
                    </div>
                    <div className={styles.kpiScopeLabel}>{t('dashboard.fixedRealTime')}</div>
                </div>

                {/* KPI 2: Alerts Today */}
                <div className={styles.kpiCard}>
                    <div className={styles.kpiHeader}>
                        <span className={styles.kpiLabel}>{t('dashboard.alertsToday')}</span>
                        <Flame size={16} className={styles.kpiIcon} />
                    </div>
                    <div className={styles.kpiValue}>{alertsTodayCount}</div>
                    <div className={styles.kpiComparison}>
                        <span className={alertsTrendingUp ? styles.trendUp : styles.trendDown}>
                            {alertsTrendingUp ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                            {alertsPercentChangeStr} {t('dashboard.vsYesterday')}
                        </span>
                    </div>
                    <div className={styles.kpiScopeLabel}>{t('dashboard.vsYesterdayFixed')}</div>
                </div>

                {/* KPI 3: Critical Unresolved */}
                <div className={`${styles.kpiCard} ${criticalUnresolvedCount > 0 ? styles.kpiCardAlert : ''}`}>
                    <div className={styles.kpiHeader}>
                        <span className={styles.kpiLabel}>{t('dashboard.criticalUnresolved')}</span>
                        <AlertTriangle size={16} className={styles.kpiIcon} />
                    </div>
                    <div className={styles.kpiValue}>{criticalUnresolvedCount}</div>
                    <div className={styles.kpiComparison}>
                        {criticalUnresolvedCount > 0 ? (
                            <span className={styles.criticalText}>{t('dashboard.criticalText')}</span>
                        ) : (
                            <span>{t('dashboard.criticalZero')}</span>
                        )}
                    </div>
                    <div className={styles.kpiScopeLabel}>{t('dashboard.fixedRealTime')}</div>
                </div>

                {/* KPI 4: Avg Response Time */}
                <div className={styles.kpiCard}>
                    <div className={styles.kpiHeader}>
                        <span className={styles.kpiLabel}>{t('dashboard.avgResponse')}</span>
                        <Clock size={16} className={styles.kpiIcon} />
                    </div>
                    <div className={styles.kpiValue}>{avgResponseStr}</div>
                    <div className={styles.kpiComparison}>
                        <span className={rtImproving ? styles.trendDown : styles.trendUp}>
                            {rtImproving ? t('dashboard.improving') : t('dashboard.worsening')}
                        </span>
                    </div>
                    <div className={styles.kpiScopeLabel}>{t('dashboard.vsYesterdayFixed')}</div>
                </div>

                {/* KPI 5: Coverage Score */}
                <div className={styles.kpiCard}>
                    <div className={styles.kpiHeader}>
                        <span className={styles.kpiLabel}>{t('dashboard.coverage')}</span>
                        <ShieldCheck size={16} className={styles.kpiIcon} />
                    </div>
                    <div className={styles.kpiValue}>{coverageScore}%</div>
                    <div className={styles.kpiComparison}>
                        <span className={styles.blindSpotWarning}>
                            {t('dashboard.blindSpots', { spots: blindSpotsStr })}
                        </span>
                    </div>
                    <div className={styles.kpiScopeLabel}>{t('dashboard.fixedRealTime')}</div>
                </div>
            </div>

            {/* 4. Main Body — 2 Columns */}
            <div className={styles.mainBody}>
                {/* Left Column — Operational Intelligence */}
                <div className={styles.leftColumn}>
                    {/* Alert Velocity Chart */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>{t('dashboard.ingestionVelocity')}</h3>
                                <p className={styles.widgetSubtitle}>{t('dashboard.velocitySubtitle')}</p>
                            </div>
                            <span className={styles.widgetScopeLabel}>{t('dashboard.scopedGlobalTime')}</span>
                        </div>

                        <div className={styles.chartContainer}>
                            {mounted && (
                                (() => {
                                    const { 
                                        AreaChart, 
                                        Area, 
                                        Line, 
                                        XAxis, 
                                        YAxis, 
                                        CartesianGrid, 
                                        Tooltip, 
                                        ResponsiveContainer,
                                        ReferenceDot
                                    } = require('recharts');

                                    return (
                                        <ResponsiveContainer width="100%" height="100%">
                                            <AreaChart data={velocityData} margin={{ top: 10, right: 30, left: 0, bottom: 5 }}>
                                                <defs>
                                                    <linearGradient id="normalBand" x1="0" y1="0" x2="0" y2="1">
                                                        <stop offset="5%" stopColor="var(--color-sage)" stopOpacity={0.15}/>
                                                        <stop offset="95%" stopColor="var(--color-sage)" stopOpacity={0.02}/>
                                                    </linearGradient>
                                                </defs>
                                                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-secondary)" vertical={false} />
                                                <XAxis 
                                                    dataKey="time" 
                                                    tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
                                                    axisLine={false} 
                                                    tickLine={false} 
                                                />
                                                <YAxis 
                                                    tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
                                                    axisLine={false} 
                                                    tickLine={false} 
                                                />
                                                <Tooltip 
                                                    contentStyle={{
                                                        background: 'var(--bg-elevated)',
                                                        border: '1px solid var(--border-primary)',
                                                        borderRadius: 'var(--radius-sm)',
                                                        color: 'var(--text-primary)',
                                                        fontSize: '13px'
                                                    }}
                                                />
                                                {/* Normal range shaded band */}
                                                <Area 
                                                    type="monotone" 
                                                    dataKey="normalMax" 
                                                    stroke="none" 
                                                    fill="url(#normalBand)" 
                                                    name={t('dashboard.normalBandMax')}
                                                />
                                                <Line 
                                                    type="monotone" 
                                                    dataKey="actual" 
                                                    stroke="var(--status-critical)" 
                                                    strokeWidth={2.5}
                                                    dot={{ r: 4, strokeWidth: 1 }}
                                                    name={t('dashboard.velocityLine')}
                                                />
                                                {/* anomalous dot indicator */}
                                                {anomalyPoint && (
                                                    <ReferenceDot 
                                                        x={anomalyPoint.time} 
                                                        y={anomalyPoint.actual} 
                                                        r={6} 
                                                        fill="var(--status-critical)" 
                                                        stroke="var(--bg-secondary)" 
                                                        strokeWidth={2}
                                                        label={{ value: anomalyLabel, position: 'top', fill: 'var(--status-critical)', fontSize: 11, fontWeight: 'bold' }} 
                                                    />
                                                )}
                                            </AreaChart>
                                        </ResponsiveContainer>
                                    );
                                })()
                            )}
                        </div>
                    </div>

                    {/* Top Threat Categories */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>{t('dashboard.topThreats')}</h3>
                                <p className={styles.widgetSubtitle}>{t('dashboard.threatsSubtitle')}</p>
                            </div>
                            <span className={styles.widgetScopeLabel}>{t('dashboard.scopedGlobalTime')}</span>
                        </div>

                        <div className={styles.threatList}>
                            {topThreatCategories.slice(0, 5).map((category, index) => (
                                <div key={index} className={styles.threatBarRow}>
                                    <div className={styles.threatInfo}>
                                        <span className={styles.threatName}>{category.name}</span>
                                        <div className={styles.threatValueContainer}>
                                            <span className={styles.threatCount}>
                                                {t(category.count !== 1 ? 'dashboard.threatHits_plural' : 'dashboard.threatHits', { count: category.count })}
                                            </span>
                                            <span className={category.pct > 0 ? styles.risingAlert : styles.fallingReassure}>
                                                ({category.pct > 0 ? '+' : ''}{category.pct}% {t('dashboard.vsYesterday')})
                                            </span>
                                        </div>
                                    </div>
                                    <div className={styles.barContainer}>
                                        <div 
                                            className={`${styles.barFill} ${category.pct > 0 ? styles.barAlarm : styles.barReassuring}`} 
                                            style={{ width: `${Math.min(100, (category.count / (topThreatCategories[0]?.count || 1)) * 100)}%` }} 
                                        />
                                    </div>
                                </div>
                            ))}
                            {topThreatCategories.length === 0 && (
                                <div className={styles.emptyStateContainer}>
                                    <span>{t('dashboard.noThreats')}</span>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Top Source IPs */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>{t('dashboard.threatSources')}</h3>
                                <p className={styles.widgetSubtitle}>{t('dashboard.sourcesSubtitle')}</p>
                            </div>
                            <span className={styles.widgetScopeLabel}>{t('dashboard.scopedGlobalTime')}</span>
                        </div>

                        <div className={styles.tableWrapper}>
                            <table className={styles.ipTable}>
                                <thead>
                                    <tr>
                                        <th>{t('dashboard.ipAddress')}</th>
                                        <th>{t('dashboard.origin')}</th>
                                        <th>{t('dashboard.hits')}</th>
                                        <th>{t('dashboard.targetedSensors')}</th>
                                        <th>{t('dashboard.firstSeen')}</th>
                                        <th>{t('dashboard.lastSeen')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {topSourceIps.map((row, index) => {
                                        const isPrivate = isPrivateIp(row.ip);
                                        return (
                                            <tr key={index}>
                                                <td className={styles.monoFont}>{row.ip}</td>
                                                <td>
                                                    {isPrivate ? (
                                                        <span className={styles.internalBadge}>{t('dashboard.internal')}</span>
                                                    ) : (
                                                        row.country
                                                    )}
                                                </td>
                                                <td><strong>{row.count}</strong></td>
                                                <td>{row.sensors}</td>
                                                <td>{row.firstSeen}</td>
                                                <td>{row.lastSeen}</td>
                                            </tr>
                                        );
                                    })}
                                    {topSourceIps.length === 0 && (
                                        <tr>
                                            <td colSpan={6} className={styles.tableEmpty}>
                                                {t('dashboard.noSources')}
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                {/* Right Column — Response Health */}
                <div className={styles.rightColumn}>
                    {/* Alert Backlog Breakdown */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>{t('dashboard.backlogTitle')}</h3>
                                <p className={styles.widgetSubtitle}>{t('dashboard.backlogSubtitle')}</p>
                            </div>
                            <span className={styles.widgetScopeLabel}>{t('dashboard.scopedGlobalTime')}</span>
                        </div>

                        {backlogTotal === 0 ? (
                            <div className={styles.backlogClearState}>
                                <ShieldCheck size={48} className={styles.clearIcon} />
                                <h4>{t('dashboard.backlogClear')}</h4>
                                <p>{t('dashboard.backlogClearText')}</p>
                            </div>
                        ) : (
                            <div className={styles.backlogContainer}>
                                <div className={styles.donutPlaceholder}>
                                    {/* Donut stats breakdown */}
                                    <div className={styles.donutStat}>
                                        <span className={styles.donutNumber}>{backlogTotal}</span>
                                        <span className={styles.donutLabel}>{t('dashboard.activeQueue')}</span>
                                    </div>
                                    {/* Inline bar for simplified breakdown */}
                                    <div className={styles.inlineDonutBar}>
                                        <div className={styles.barNew} style={{ flex: backlogNew }} title={t('alerts.status.new')} />
                                        <div className={styles.barInvestigating} style={{ flex: backlogInvestigating }} title={t('alerts.status.needs_review')} />
                                        <div className={styles.barResolved} style={{ flex: backlogResolved }} title={t('dashboard.backlogLegendResolved', { count: backlogResolved })} />
                                        <div className={styles.barFalsePositive} style={{ flex: backlogFalsePositives }} title={t('dashboard.backlogLegendFalsePositives', { count: backlogFalsePositives })} />
                                    </div>
                                </div>

                                <div className={styles.backlogLegend}>
                                    <div className={styles.legendItem}>
                                        <span className={`${styles.dot} ${styles.dotNew}`} />
                                        <span>{t('dashboard.backlogLegendNew', { count: backlogNew })}</span>
                                    </div>
                                    <div className={styles.legendItem}>
                                        <span className={`${styles.dot} ${styles.dotInvestigating}`} />
                                        <span>{t('dashboard.backlogLegendInvestigating', { count: backlogInvestigating })}</span>
                                    </div>
                                    <div className={styles.legendItem}>
                                        <span className={`${styles.dot} ${styles.dotResolved}`} />
                                        <span>{t('dashboard.backlogLegendResolved', { count: backlogResolved })}</span>
                                    </div>
                                    <div className={styles.legendItem}>
                                        <span className={`${styles.dot} ${styles.dotFalsePositive}`} />
                                        <span>{t('dashboard.backlogLegendFalsePositives', { count: backlogFalsePositives })}</span>
                                    </div>
                                </div>

                                <div className={styles.oldestAlertAlertBox}>
                                    <strong>{t('dashboard.oldestUnreviewed', { duration: oldestUnreviewedStr })}</strong>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Sensor Grid */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>{t('dashboard.gridTitle')}</h3>
                                <p className={styles.widgetSubtitle}>{t('dashboard.gridSubtitle')}</p>
                            </div>
                            <span className={styles.widgetScopeLabel}>{t('dashboard.scopedGlobalTime')}</span>
                        </div>

                        <div className={styles.sensorGrid}>
                            {sensors.map(sensor => {
                                let statusClass = styles.sensorGreen;
                                if (sensor.status === 'degraded' || sensor.status === 'warning') {
                                    statusClass = styles.sensorAmber;
                                } else if (sensor.status === 'offline') {
                                    statusClass = styles.sensorRed;
                                }

                                return (
                                    <Link 
                                        href={`/sensors/${sensor.id}`} 
                                        key={sensor.id} 
                                        className={`${styles.sensorTile} ${statusClass}`}
                                    >
                                        <div className={styles.tileHeader}>
                                            <span className={styles.tileHostname}>{sensor.hostname}</span>
                                            <span className={`${styles.statusIndicator} ${sensor.status}`} />
                                        </div>
                                        <div className={styles.tileInfo}>
                                            <span>CPU: {typeof sensor.metadata?.health_data?.cpu_percent === 'number' ? sensor.metadata.health_data.cpu_percent.toFixed(1) : '0.0'}%</span>
                                            <span>RAM: {typeof sensor.metadata?.health_data?.memory_mb === 'number' ? (sensor.metadata.health_data.memory_mb / 81.92).toFixed(1) : '0.0'}%</span>
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    </div>

                    {/* Response Time Trend Sparkline */}
                    <div className={styles.widgetCard}>
                        <div className={styles.widgetHeader}>
                            <div>
                                <h3 className={styles.widgetTitle}>{t('dashboard.trendTitle')}</h3>
                                <p className={styles.widgetSubtitle}>{t('dashboard.trendSubtitle')}</p>
                            </div>
                            <span className={styles.widgetScopeLabel}>{t('dashboard.fixed7Days')}</span>
                        </div>

                        <div className={styles.sparklineChart}>
                            {mounted && (
                                (() => {
                                    const { LineChart, Line, ResponsiveContainer } = require('recharts');
                                    return (
                                        <ResponsiveContainer width="100%" height={80}>
                                            <LineChart data={responseTimeTrendData}>
                                                <Line 
                                                    type="monotone" 
                                                    dataKey="val" 
                                                    stroke="var(--color-sage)" 
                                                    strokeWidth={2} 
                                                    dot={false} 
                                                />
                                            </LineChart>
                                        </ResponsiveContainer>
                                    );
                                })()
                            )}
                        </div>
                        
                        <div className={styles.trendSummaryText}>
                            {resolvedCount > 0 ? (
                                <span>
                                    {t('dashboard.trendSummary', {
                                        direction: rtImproving ? t('dashboard.trendDirectionDown') : t('dashboard.trendDirectionUp'),
                                        trend: rtImproving ? t('dashboard.trendWordImproving') : t('dashboard.trendWordWorsening')
                                    })}
                                </span>
                            ) : (
                                <span>{t('dashboard.noTrend')}</span>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* 5. Bottom Strip — 4 columns */}
            <div className={styles.bottomStrip}>
                <div className={styles.bottomColumn}>
                    <span className={styles.bottomLabel}>{t('dashboard.peakActivity')}</span>
                    <span className={styles.bottomValue}>{peakActivityHour}</span>
                </div>
                <div className={styles.bottomColumn}>
                    <span className={styles.bottomLabel}>{t('dashboard.busiestSensor')}</span>
                    <span className={styles.bottomValue}>{busiestSensor}</span>
                </div>
                <div className={styles.bottomColumn}>
                    <span className={styles.bottomLabel}>{t('dashboard.commonThreat')}</span>
                    <span className={styles.bottomValue}>{mostCommonThreat}</span>
                </div>
                <div className={styles.bottomColumn}>
                    <span className={styles.bottomLabel}>{t('dashboard.fpRate')}</span>
                    <span className={styles.bottomValue}>{falsePositiveRateWeekly}</span>
                    <span className={styles.bottomFixedLabel}>{t('dashboard.fixedWeeklyFigure')}</span>
                </div>
            </div>
        </div>
    );
}