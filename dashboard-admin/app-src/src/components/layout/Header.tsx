'use client';

import { mockSystemStatus } from '@/lib/mock-data';
import styles from './Header.module.css';

interface HeaderProps {
    title: string;
    description?: string;
}

export default function Header({ title, description }: HeaderProps) {
    // Check if all systems are operational
    const allOperational = mockSystemStatus.every(s => s.status === 'operational');
    const degradedCount = mockSystemStatus.filter(s => s.status === 'degraded').length;
    const downCount = mockSystemStatus.filter(s => s.status === 'down').length;

    let statusText = 'All Systems Operational';
    let statusClass = styles.statusOperational;

    if (downCount > 0) {
        statusText = `${downCount} System${downCount > 1 ? 's' : ''} Down`;
        statusClass = styles.statusDown;
    } else if (degradedCount > 0) {
        statusText = `${degradedCount} System${degradedCount > 1 ? 's' : ''} Degraded`;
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
                    Last updated: {new Date().toLocaleTimeString()}
                </div>
            </div>
        </header>
    );
}
