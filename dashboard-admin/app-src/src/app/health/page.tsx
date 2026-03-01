'use client';

import { useState, useEffect } from 'react';
import { Activity, Database, Server, AlertCircle, CheckCircle, Clock } from 'lucide-react';
import { healthService } from '@/lib/api-services';
import styles from './health.module.css';

export default function HealthPage() {
    const [healthData, setHealthData] = useState<any>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [lastUpdate, setLastUpdate] = useState<Date>(new Date());

    useEffect(() => {
        fetchHealthData();
        const interval = setInterval(() => {
            fetchHealthData();
        }, 30000); // Refresh every 30 seconds

        return () => clearInterval(interval);
    }, []);

    const fetchHealthData = async () => {
        try {
            setIsLoading(true);
            const data = await healthService.getDetailedHealth();
            setHealthData(data);
            setLastUpdate(new Date());
        } catch (error) {
            console.error('Failed to fetch health data:', error);
        } finally {
            setIsLoading(false);
        }
    };

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'healthy':
            case 'running':
            case 'connected':
            case 'ok':
                return 'success';
            case 'degraded':
            case 'warning':
                return 'warning';
            case 'disconnected':
            case 'error':
                return 'error';
            default:
                return 'neutral';
        }
    };

    const getStatusIcon = (status: string) => {
        const color = getStatusColor(status);
        if (color === 'success') return <CheckCircle size={20} className={styles.iconSuccess} />;
        if (color === 'error') return <AlertCircle size={20} className={styles.iconError} />;
        return <Activity size={20} className={styles.iconWarning} />;
    };

    if (isLoading && !healthData) {
        return (
            <div className={styles.page}>
                <div className={styles.loading}>Loading health data...</div>
            </div>
        );
    }

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>System Health</h1>
                    <p className={styles.subtitle}>Real-time monitoring of system status and performance</p>
                </div>
                <div className={styles.lastUpdate}>
                    <Clock size={14} />
                    Last updated: {lastUpdate.toLocaleTimeString()}
                </div>
            </div>

            {/* Overall Status */}
            <div className={`${styles.statusCard} ${styles[getStatusColor(healthData?.status)]}`}>
                <div className={styles.statusIcon}>
                    {getStatusIcon(healthData?.status)}
                </div>
                <div>
                    <div className={styles.statusLabel}>Overall Status</div>
                    <div className={styles.statusValue}>
                        {healthData?.status?.toUpperCase() || 'UNKNOWN'}
                    </div>
                </div>
                <div className={styles.uptimeSection}>
                    <div className={styles.uptimeLabel}>Uptime</div>
                    <div className={styles.uptimeValue}>{healthData?.uptime?.formatted || 'N/A'}</div>
                </div>
            </div>

            {/* Services Grid */}
            <div className={styles.servicesGrid}>
                {/* API Service */}
                <div className={styles.serviceCard}>
                    <div className={styles.serviceHeader}>
                        <Server size={20} />
                        <h3>API Service</h3>
                    </div>
                    <div className={styles.serviceBody}>
                        <div className={styles.metric}>
                            <span className={styles.metricLabel}>Status</span>
                            <span className={`${styles.badge} ${styles[getStatusColor(healthData?.services?.api?.status)]}`}>
                                {healthData?.services?.api?.status || 'Unknown'}
                            </span>
                        </div>
                        <div className={styles.metric}>
                            <span className={styles.metricLabel}>Version</span>
                            <span className={styles.metricValue}>{healthData?.services?.api?.version || 'N/A'}</span>
                        </div>
                    </div>
                </div>

                {/* Database Service */}
                <div className={styles.serviceCard}>
                    <div className={styles.serviceHeader}>
                        <Database size={20} />
                        <h3>Database</h3>
                    </div>
                    <div className={styles.serviceBody}>
                        <div className={styles.metric}>
                            <span className={styles.metricLabel}>Status</span>
                            <span className={`${styles.badge} ${styles[getStatusColor(healthData?.services?.database?.status)]}`}>
                                {healthData?.services?.database?.status || 'Unknown'}
                            </span>
                        </div>
                        <div className={styles.metric}>
                            <span className={styles.metricLabel}>Type</span>
                            <span className={styles.metricValue}>{healthData?.services?.database?.type || 'N/A'}</span>
                        </div>
                        <div className={styles.metric}>
                            <span className={styles.metricLabel}>Latency</span>
                            <span className={styles.metricValue}>{healthData?.services?.database?.latency || 'N/A'}</span>
                        </div>
                    </div>
                </div>

                {/* System Info */}
                <div className={styles.serviceCard}>
                    <div className={styles.serviceHeader}>
                        <Activity size={20} />
                        <h3>System</h3>
                    </div>
                    <div className={styles.serviceBody}>
                        <div className={styles.metric}>
                            <span className={styles.metricLabel}>Node Version</span>
                            <span className={styles.metricValue}>{healthData?.system?.nodeVersion || 'N/A'}</span>
                        </div>
                        <div className={styles.metric}>
                            <span className={styles.metricLabel}>Platform</span>
                            <span className={styles.metricValue}>{healthData?.system?.platform || 'N/A'}</span>
                        </div>
                        <div className={styles.metric}>
                            <span className={styles.metricLabel}>Memory Usage</span>
                            <span className={styles.metricValue}>
                                {healthData?.system?.memory?.used || 'N/A'} / {healthData?.system?.memory?.total || 'N/A'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Metrics Summary */}
            <div className={styles.metricsSection}>
                <h2 className={styles.sectionTitle}>System Metrics</h2>
                <div className={styles.metricsGrid}>
                    <div className={styles.metricCard}>
                        <div className={styles.metricCardLabel}>Total Alerts</div>
                        <div className={styles.metricCardValue}>{healthData?.metrics?.alerts?.total || 0}</div>
                    </div>
                    <div className={styles.metricCard}>
                        <div className={styles.metricCardLabel}>Total Sensors</div>
                        <div className={styles.metricCardValue}>{healthData?.metrics?.sensors?.total || 0}</div>
                    </div>
                    <div className={styles.metricCard}>
                        <div className={styles.metricCardLabel}>Active Sensors</div>
                        <div className={styles.metricCardValue}>{healthData?.metrics?.sensors?.active || 0}</div>
                    </div>
                    <div className={styles.metricCard}>
                        <div className={styles.metricCardLabel}>Offline Sensors</div>
                        <div className={styles.metricCardValue}>{healthData?.metrics?.sensors?.offline || 0}</div>
                    </div>
                </div>
            </div>

            <button className={styles.refreshButton} onClick={fetchHealthData} disabled={isLoading}>
                {isLoading ? 'Refreshing...' : 'Refresh Now'}
            </button>
        </div>
    );
}
