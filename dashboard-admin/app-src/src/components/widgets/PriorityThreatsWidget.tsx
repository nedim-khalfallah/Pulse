'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { mockAlerts } from '@/lib/mock-data';
import styles from '@/app/page.module.css';

export default function PriorityThreatsWidget() {
    const topAlerts = mockAlerts
        .filter(a => a.status === 'new')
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
            <div className={styles.alertsList}>
                {topAlerts.map((alert, index) => (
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
        </div>
    );
}
