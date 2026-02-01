'use client';

import { useState, useEffect } from 'react';
import { TrendingUp } from 'lucide-react';
import styles from '@/app/page.module.css';
import { metricsService } from '@/lib/api-services';

export default function CriticalKPI() {
    const [value, setValue] = useState(0);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function fetchData() {
            try {
                const metrics = await metricsService.getDashboardMetrics();
                setValue(metrics.criticalAlerts);
            } catch (error) {
                console.error('Failed to fetch critical metric:', error);
            } finally {
                setIsLoading(false);
            }
        }
        fetchData();
    }, []);

    return (
        <div className={styles.kpiCard}>
            <div className={styles.kpiIcon}><TrendingUp size={20} /></div>
            <div className={styles.kpiContent}>
                <div className={styles.kpiValue}>{isLoading ? '...' : value}</div>
                <div className={styles.kpiLabel}>Critical</div>
            </div>
        </div>
    );
}
