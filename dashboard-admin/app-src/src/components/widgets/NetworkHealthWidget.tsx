'use client';

import { Activity, Globe, Shield } from 'lucide-react';
import { mockSensors } from '@/lib/mock-data';
import styles from '@/app/page.module.css';

export default function NetworkHealthWidget() {
    const problemSensors = mockSensors.filter(s => s.status !== 'online');

    return (
        <div className={styles.coolCard}>
            <div className={styles.coolCardHeader}>
                <h3 className={styles.coolCardTitle}>Network Health</h3>
                <Globe size={16} className={styles.cardIcon} />
            </div>

            {problemSensors.length === 0 ? (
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
                            <span className={`${styles.statusBadge} ${styles[sensor.status]}`}>
                                {sensor.status}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
