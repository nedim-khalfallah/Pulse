'use client';

import { useState, useEffect } from 'react';
import { Activity, Globe, Shield } from 'lucide-react';
import { sensorsService } from '@/lib/api-services';
import { Sensor } from '@/lib/types';
import styles from '@/app/page.module.css';

export default function NetworkHealthWidget() {
    const [sensors, setSensors] = useState<Sensor[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let isMounted = true;
        async function fetchSensors() {
            try {
                const data = await sensorsService.getSensors();
                if (isMounted) {
                    setSensors(data);
                }
            } catch (err) {
                console.error('Failed to load network health sensors:', err);
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        }
        fetchSensors();
        return () => {
            isMounted = false;
        };
    }, []);

    const problemSensors = sensors.filter(s => s.status !== 'online' && s.status !== 'active');

    return (
        <div className={styles.coolCard}>
            <div className={styles.coolCardHeader}>
                <h3 className={styles.coolCardTitle}>Network Health</h3>
                <Globe size={16} className={styles.cardIcon} />
            </div>

            {loading ? (
                <div className={styles.healthyState}>
                    <p>Loading...</p>
                </div>
            ) : problemSensors.length === 0 ? (
                <div className={styles.healthyState}>
                    <div className={styles.healthyIcon}>
                        <Shield size={32} />
                    </div>
                    <p>All Systems Nominal</p>
                    <span className={styles.healthySub}>No degraded sensors</span>
                </div>
            ) : (
                <div className={styles.sensorsList}>
                    {problemSensors.map(sensor => (
                        <div key={sensor.id} className={styles.sensorItem}>
                            <div className={styles.sensorIconWrapper}>
                                <Activity size={16} />
                            </div>
                            <div className={styles.sensorContent}>
                                <div className={styles.sensorName}>{sensor.hostname}</div>
                                <div className={styles.sensorMeta}>{sensor.ipAddress}</div>
                            </div>
                            <span className={`${styles.statusBadge} ${styles[sensor.status] || styles.offline}`}>
                                {sensor.status}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
