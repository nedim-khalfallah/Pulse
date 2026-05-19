'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { alertsService } from '@/lib/api-services';
import { Alert } from '@/lib/types';
import styles from '@/app/page.module.css';

export default function PriorityThreatsWidget() {
    const [alerts, setAlerts] = useState<Alert[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let isMounted = true;
        async function fetchAlerts() {
            try {
                const response = await alertsService.getAlerts({ state: 'new' });
                if (isMounted) {
                    setAlerts(response.alerts || []);
                }
            } catch (err) {
                console.error('Failed to load priority threats:', err);
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        }
        fetchAlerts();
        return () => {
            isMounted = false;
        };
    }, []);

    const topAlerts = [...alerts]
        .sort((a, b) => {
            const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
            return severityOrder[a.severity] - severityOrder[b.severity];
        })
        .slice(0, 5);

    return (
        <div className={styles.coolCard}>
            <div className={styles.coolCardHeader}>
                <h3 className={styles.coolCardTitle}>Priority Threats</h3>
                <Link href="/alerts" className={styles.viewAllLink}>
                    View All <ArrowRight size={14} />
                </Link>
            </div>
            
            {loading ? (
                <div className={styles.alertsList}>
                    <p style={{ padding: '16px', color: 'var(--color-text-secondary)' }}>Loading...</p>
                </div>
            ) : topAlerts.length === 0 ? (
                <div className={styles.alertsList}>
                    <p style={{ padding: '16px', color: 'var(--color-text-secondary)', textAlign: 'center' }}>No priority threats found</p>
                </div>
            ) : (
                <div className={styles.alertsList}>
                    {topAlerts.map((alert) => (
                        <div key={alert.id} className={styles.alertItem}>
                            <div className={`${styles.pulseDot} ${styles[alert.severity]}`} />
                            <div className={styles.alertContent}>
                                <div className={styles.alertName}>{alert.ruleName}</div>
                                <div className={styles.alertMeta}>
                                    {alert.sensorId} • {new Date(alert.timestamp).toLocaleTimeString()}
                                </div>
                            </div>
                            <div className={styles.alertTag}>{alert.severity}</div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
