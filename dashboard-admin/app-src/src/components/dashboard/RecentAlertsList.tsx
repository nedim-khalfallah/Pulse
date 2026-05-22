'use client';

import { useRouter } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import styles from './RecentAlertsList.module.css';
import { Alert } from '@/lib/types';

function timeAgo(dateStr: string): string {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
    const days = Math.floor(hrs / 24);
    return `${days} day${days === 1 ? '' : 's'} ago`;
}

interface RecentAlertsListProps {
    alerts: Alert[];
    isLoading: boolean;
}

const SEVERITY_LABELS: Record<string, string> = {
    critical: 'Critical',
    high: 'High',
    medium: 'Medium',
    low: 'Low',
};

const STATUS_LABELS: Record<string, string> = {
    new: 'New',
    acknowledged: 'Acknowledged',
    in_progress: 'In Progress',
    investigating: 'In Progress',
    resolved: 'Resolved',
    dismissed: 'Dismissed',
    false_positive: 'Dismissed',
};

export default function RecentAlertsList({ alerts, isLoading }: RecentAlertsListProps) {
    const router = useRouter();

    if (isLoading) {
        return (
            <div className={styles.list}>
                {[...Array(5)].map((_, i) => (
                    <div key={i} className={styles.skeletonRow} />
                ))}
            </div>
        );
    }

    if (alerts.length === 0) {
        return (
            <div className={styles.empty}>
                <ShieldAlert size={32} opacity={0.4} />
                <p>No alerts in the last 24 hours — all clear!</p>
            </div>
        );
    }

    return (
        <div className={styles.list}>
            {alerts.map((alert) => {
                const timeAgoStr = alert.timestamp ? timeAgo(alert.timestamp) : '—';

                const severityKey = (alert.severity || '').toLowerCase();
                const stateKey = (alert.status || '').toLowerCase();

                return (
                    <button
                        key={alert.id}
                        className={styles.row}
                        onClick={() => router.push('/alerts')}
                        title="View all alerts"
                    >
                        <span className={`${styles.badge} ${styles[severityKey]}`}>
                            {SEVERITY_LABELS[severityKey] ?? alert.severity}
                        </span>
                        <span className={styles.description}>
                            {alert.ruleDescription || alert.ruleName || 'Security alert detected'}
                        </span>
                        <span className={styles.time}>{timeAgoStr}</span>
                        <span className={`${styles.state} ${styles[`state_${stateKey}`]}`}>
                            {STATUS_LABELS[stateKey] ?? alert.status}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
