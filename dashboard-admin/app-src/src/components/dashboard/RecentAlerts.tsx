'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { Alert } from '@/lib/types';
import { formatRelativeTime, getSeverityClass } from '@/lib/utils';
import styles from './RecentAlerts.module.css';

interface RecentAlertsProps {
    alerts: Alert[];
}

export default function RecentAlerts({ alerts }: RecentAlertsProps) {
    if (alerts.length === 0) {
        return (
            <div className={styles.container}>
                <div className={styles.header}>
                    <h3 className={styles.title}>Recent Alerts</h3>
                </div>
                <div className={styles.emptyState}>
                    <p>No alerts detected in the last 24 hours.</p>
                    <p className={styles.emptySubtext}>All systems are operating normally.</p>
                </div>
            </div>
        );
    }

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: 0.2 }}
            className={styles.container}
        >
            <div className={styles.header}>
                <h3 className={styles.title}>Recent Alerts</h3>
                <Link href="/alerts" className={styles.viewAll}>
                    View All
                    <ArrowRight size={14} />
                </Link>
            </div>
            <div className={styles.tableWrapper}>
                <table className={styles.table}>
                    <thead>
                        <tr>
                            <th>Time</th>
                            <th>Severity</th>
                            <th>Rule Name</th>
                            <th>Sensor</th>
                        </tr>
                    </thead>
                    <tbody>
                        {alerts.slice(0, 5).map((alert, index) => (
                            <motion.tr
                                key={alert.id}
                                initial={{ opacity: 0, x: -10 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ duration: 0.15, delay: 0.03 * index }}
                            >
                                <td className={styles.timeCell}>
                                    {formatRelativeTime(alert.timestamp)}
                                </td>
                                <td>
                                    <span className={`badge ${getSeverityClass(alert.severity)}`}>
                                        {alert.severity}
                                    </span>
                                </td>
                                <td className={styles.ruleCell}>
                                    <Link href={`/alerts/${alert.id}`} className={styles.ruleLink}>
                                        {alert.ruleName}
                                    </Link>
                                </td>
                                <td className={styles.sensorCell}>
                                    {alert.sensorId}
                                </td>
                            </motion.tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </motion.div>
    );
}
