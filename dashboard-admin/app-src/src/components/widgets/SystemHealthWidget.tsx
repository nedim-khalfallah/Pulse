'use client';

import { CheckCircle, AlertOctagon, XCircle } from 'lucide-react';
import styles from '@/app/page.module.css';

export default function SystemHealthWidget() {
    const services = [
        { name: 'Database', status: 'operational' },
        { name: 'API Gateway', status: 'operational' },
        { name: 'Auth Service', status: 'operational' },
        { name: 'Ingestion', status: 'operational' },
        { name: 'Notification', status: 'degraded' },
    ];

    return (
        <div className={styles.coolCard}>
            <div className={styles.coolCardHeader}>
                <h3 className={styles.coolCardTitle}>System Components</h3>
            </div>
            <div className={styles.alertsList}>
                {services.map((service) => (
                    <div key={service.name} className={styles.sensorItem} style={{ cursor: 'default' }}>
                        <div className={styles.sensorContent}>
                            <div className={styles.sensorName}>{service.name}</div>
                        </div>
                        {service.status === 'operational' ? (
                            <CheckCircle size={16} style={{ color: 'var(--status-success)' }} />
                        ) : service.status === 'degraded' ? (
                            <AlertOctagon size={16} style={{ color: 'var(--status-warning)' }} />
                        ) : (
                            <XCircle size={16} style={{ color: 'var(--status-critical)' }} />
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}
