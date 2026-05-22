'use client';

import React from 'react';
import styles from './KpiCard.module.css';

type CardStatus = 'ok' | 'warning' | 'critical' | 'neutral';

interface KpiCardProps {
    icon: React.ReactNode;
    value: string | number;
    label: string;
    subLabel?: string;
    status?: CardStatus;
    isLoading?: boolean;
}

export default function KpiCard({
    icon,
    value,
    label,
    subLabel,
    status = 'neutral',
    isLoading = false,
}: KpiCardProps) {
    return (
        <div className={`${styles.card} ${styles[status]}`}>
            <div className={styles.iconWrap}>{icon}</div>
            <div className={styles.body}>
                <div className={styles.value}>
                    {isLoading ? <span className={styles.skeleton} /> : value}
                </div>
                <div className={styles.label}>{label}</div>
                {subLabel && <div className={styles.subLabel}>{subLabel}</div>}
            </div>
        </div>
    );
}
