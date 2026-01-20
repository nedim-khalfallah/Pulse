import { AlertTriangle } from 'lucide-react';
import styles from '@/app/page.module.css';

interface Props {
    value: number;
}

export default function AlertsKPI({ value }: Props) {
    return (
        <div className={styles.kpiCard}>
            <div className={styles.kpiIcon}><AlertTriangle size={20} /></div>
            <div className={styles.kpiContent}>
                <div className={styles.kpiValue}>{value}</div>
                <div className={styles.kpiLabel}>Alerts (24h)</div>
            </div>
        </div>
    );
}
