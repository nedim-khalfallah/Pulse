'use client';

import { mockSystemStatus } from '@/lib/mock-data';
import { useTranslation } from '@/i18n/provider';
import styles from './Header.module.css';

interface HeaderProps {
    title: string;
    description?: string;
}

export default function Header({ title, description }: HeaderProps) {
    const { t } = useTranslation();

    // Check if all systems are operational
    const allOperational = mockSystemStatus.every(s => s.status === 'operational');
    const degradedCount = mockSystemStatus.filter(s => s.status === 'degraded').length;
    const downCount = mockSystemStatus.filter(s => s.status === 'down').length;

    let statusText = t('header.systemOperational');
    let statusClass = styles.statusOperational;

    if (downCount > 0) {
        statusText = downCount > 1
            ? t('header.systemsDown_plural', { count: downCount.toString() })
            : t('header.systemsDown', { count: downCount.toString() });
        statusClass = styles.statusDown;
    } else if (degradedCount > 0) {
        statusText = degradedCount > 1
            ? t('header.systemsDegraded_plural', { count: degradedCount.toString() })
            : t('header.systemsDegraded', { count: degradedCount.toString() });
        statusClass = styles.statusDegraded;
    }

    return (
        <header className={styles.header}>
            <div className={styles.titleSection}>
                <h1 className={styles.title}>{title}</h1>
                {description && <p className={styles.description}>{description}</p>}
            </div>

            <div className={styles.statusSection}>
                <div className={`${styles.statusBadge} ${statusClass}`}>
                    <span className={styles.statusDot}></span>
                    <span>{statusText}</span>
                </div>
                <div className={styles.timestamp}>
                    {t('header.lastUpdated')}: {new Date().toLocaleTimeString()}
                </div>
            </div>
        </header>
    );
}
