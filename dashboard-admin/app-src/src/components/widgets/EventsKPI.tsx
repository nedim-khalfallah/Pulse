import { Activity } from 'lucide-react';
import styles from '@/app/page.module.css';

interface Props {
    value: number;
}

export default function EventsKPI({ value }: Props) {
    return (
        <div className={styles.kpiCard}>
            <div className={styles.kpiIcon}><Activity size={20} /></div>
            <div className={styles.kpiContent}>
                <div className={styles.kpiValue}>{(value / 1000).toFixed(1)}k</div>
                <div className={styles.kpiLabel}>Events</div>
            </div>
        </div>
    );
}
