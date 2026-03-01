'use client';

import { useState, useEffect } from 'react';
import { Radio } from 'lucide-react';
import styles from '@/app/page.module.css';
import { metricsService } from '@/lib/api-services';

export default function SensorsKPI() {
    const [active, setActive] = useState(0);
    const [total, setTotal] = useState(0);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function fetchData() {
            try {
                const metrics = await metricsService.getDashboardMetrics();
                setActive(metrics.activeSensors);
                setTotal(metrics.totalSensors);
            } catch (error) {
                console.error('Failed to fetch sensor metrics:', error);
            } finally {
                setIsLoading(false);
            }
        }
        fetchData();
    }, []);

    return (
        <div className={styles.kpiCard}>
            <div className={styles.kpiIcon}><Radio size={20} /></div>
            <div className={styles.kpiContent}>
                <div className={styles.kpiValue}>{isLoading ? '...' : `${active}/${total}`}</div>
                <div className={styles.kpiLabel}>Sensors</div>
            </div>
        </div>
    );
}
