'use client';

import { useState, useEffect } from 'react';
import { Activity } from 'lucide-react';
import styles from '@/app/page.module.css';
import { metricsService } from '@/lib/api-services';

export default function EventsKPI() {
    const [value, setValue] = useState('0');
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        let isMounted = true;
        async function fetchData() {
            try {
                const metrics = await metricsService.getDashboardMetrics();
                if (!isMounted) return;
                const formatted = metrics.eventsToday > 0
                    ? (metrics.eventsToday / 1000).toFixed(1) + 'k'
                    : '0';
                setValue(formatted);
            } catch (error) {
                console.error('Failed to fetch events metric:', error);
            } finally {
                if (isMounted) setIsLoading(false);
            }
        }
        fetchData();
        const intervalId = setInterval(fetchData, 5000);
        return () => {
            isMounted = false;
            clearInterval(intervalId);
        };
    }, []);

    return (
        <div className={styles.kpiCard}>
            <div className={styles.kpiIcon}><Activity size={20} /></div>
            <div className={styles.kpiContent}>
                <div className={styles.kpiValue}>{isLoading ? '...' : value}</div>
                <div className={styles.kpiLabel}>Events</div>
            </div>
        </div>
    );
}
