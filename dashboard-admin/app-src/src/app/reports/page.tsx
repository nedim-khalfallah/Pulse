'use client';

import { useState, useEffect, useCallback } from 'react';
import { FileText, Clock, TrendingUp, Download, BarChart2, AlertTriangle, Radio } from 'lucide-react';
import styles from './reports.module.css';

interface Statistics {
    totalAlerts: number;
    criticalAlerts: number;
    highAlerts: number;
    mediumAlerts: number;
    lowAlerts: number;
    activeSensors: number;
    totalSensors: number;
    eventsToday: number;
}

export default function ReportsPage() {
    const [stats, setStats] = useState<Statistics | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isGenerating, setIsGenerating] = useState(false);
    const [generateMsg, setGenerateMsg] = useState('');
    const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

    const fetchStats = useCallback(async () => {
        setIsLoading(true);
        try {
            const { reportsService } = await import('@/lib/api-services');
            const data = await reportsService.getStatistics();
            setStats(data);
            setLastUpdated(new Date());
        } catch (error) {
            console.error('Failed to fetch statistics:', error);
            // Fallback placeholder
            setStats({
                totalAlerts: 0,
                criticalAlerts: 0,
                highAlerts: 0,
                mediumAlerts: 0,
                lowAlerts: 0,
                activeSensors: 0,
                totalSensors: 0,
                eventsToday: 0,
            });
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchStats();
    }, [fetchStats]);

    const handleGenerateReport = async (type: 'alerts' | 'sensors') => {
        setIsGenerating(true);
        setGenerateMsg('');
        try {
            const { reportsService } = await import('@/lib/api-services');
            const blob = type === 'alerts'
                ? await reportsService.exportAlerts()
                : await reportsService.exportSensors();

            // Trigger download
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `vetraguard-${type}-report-${new Date().toISOString().split('T')[0]}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            setGenerateMsg(`${type === 'alerts' ? 'Alerts' : 'Sensors'} report downloaded successfully.`);
        } catch (error: any) {
            setGenerateMsg(error.response?.data?.message || 'Failed to generate report. Please try again.');
        } finally {
            setIsGenerating(false);
        }
    };

    const formatTimeAgo = (date: Date) => {
        const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
        if (seconds < 60) return 'just now';
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) return `${minutes}m ago`;
        const hours = Math.floor(minutes / 60);
        return `${hours}h ago`;
    };

    return (
        <div className={styles.container}>
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>Security Reports</h1>
                    <p className={styles.subtitle}>
                        Export and analyze security data from your sensors and alerts
                    </p>
                </div>
                <div className={styles.headerActions}>
                    {lastUpdated && (
                        <div className={styles.metadata}>
                            <div className={styles.metadataItem}>
                                <Clock size={16} />
                                <span>Updated: {formatTimeAgo(lastUpdated)}</span>
                            </div>
                        </div>
                    )}
                    <button
                        className={styles.generateBtn}
                        onClick={() => fetchStats()}
                        disabled={isLoading}
                    >
                        <TrendingUp size={16} />
                        Refresh Stats
                    </button>
                </div>
            </div>

            {generateMsg && (
                <div className={`${styles.msgBanner} ${generateMsg.includes('Failed') ? styles.msgError : styles.msgSuccess}`}>
                    {generateMsg}
                </div>
            )}

            {/* Statistics Cards */}
            {isLoading ? (
                <div className={styles.loadingState}>Loading statistics...</div>
            ) : stats && (
                <div className={styles.statsGrid}>
                    <div className={styles.statCard}>
                        <div className={styles.statIcon}><AlertTriangle size={20} /></div>
                        <div className={styles.statValue}>{stats.totalAlerts ?? 0}</div>
                        <div className={styles.statLabel}>Total Alerts</div>
                    </div>
                    <div className={`${styles.statCard} ${styles.critical}`}>
                        <div className={styles.statIcon}><AlertTriangle size={20} /></div>
                        <div className={styles.statValue}>{stats.criticalAlerts ?? 0}</div>
                        <div className={styles.statLabel}>Critical</div>
                    </div>
                    <div className={`${styles.statCard} ${styles.high}`}>
                        <div className={styles.statIcon}><AlertTriangle size={20} /></div>
                        <div className={styles.statValue}>{stats.highAlerts ?? 0}</div>
                        <div className={styles.statLabel}>High</div>
                    </div>
                    <div className={`${styles.statCard} ${styles.medium}`}>
                        <div className={styles.statIcon}><AlertTriangle size={20} /></div>
                        <div className={styles.statValue}>{stats.mediumAlerts ?? 0}</div>
                        <div className={styles.statLabel}>Medium</div>
                    </div>
                    <div className={styles.statCard}>
                        <div className={styles.statIcon}><Radio size={20} /></div>
                        <div className={styles.statValue}>{stats.activeSensors ?? 0}/{stats.totalSensors ?? 0}</div>
                        <div className={styles.statLabel}>Active Sensors</div>
                    </div>
                    <div className={styles.statCard}>
                        <div className={styles.statIcon}><BarChart2 size={20} /></div>
                        <div className={styles.statValue}>{(stats.eventsToday ?? 0).toLocaleString()}</div>
                        <div className={styles.statLabel}>Events Today</div>
                    </div>
                </div>
            )}

            {/* Export Cards */}
            <h2 className={styles.sectionTitle}>Export Reports</h2>
            <div className={styles.reportsList}>
                <div className={styles.reportCard}>
                    <div className={styles.cardHeader}>
                        <div className={styles.cardIcon}><FileText size={24} /></div>
                        <div className={styles.cardContent}>
                            <h3 className={styles.reportTitle}>Alerts Report</h3>
                            <p className={styles.reportPeriod}>Export all alerts as CSV</p>
                        </div>
                    </div>
                    <div className={styles.cardFooter}>
                        <span className={styles.footerMeta}>Includes severity, status, timestamps, and sensor info</span>
                        <button
                            className={styles.exportBtn}
                            onClick={() => handleGenerateReport('alerts')}
                            disabled={isGenerating}
                        >
                            <Download size={14} />
                            {isGenerating ? 'Generating...' : 'Export CSV'}
                        </button>
                    </div>
                </div>

                <div className={styles.reportCard}>
                    <div className={styles.cardHeader}>
                        <div className={styles.cardIcon}><Radio size={24} /></div>
                        <div className={styles.cardContent}>
                            <h3 className={styles.reportTitle}>Sensors Report</h3>
                            <p className={styles.reportPeriod}>Export all sensor data as CSV</p>
                        </div>
                    </div>
                    <div className={styles.cardFooter}>
                        <span className={styles.footerMeta}>Includes status, location, last seen, and event counts</span>
                        <button
                            className={styles.exportBtn}
                            onClick={() => handleGenerateReport('sensors')}
                            disabled={isGenerating}
                        >
                            <Download size={14} />
                            {isGenerating ? 'Generating...' : 'Export CSV'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
