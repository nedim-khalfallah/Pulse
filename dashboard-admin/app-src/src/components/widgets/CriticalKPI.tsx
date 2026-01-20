import { TrendingUp } from 'lucide-react';
import styles from '@/app/page.module.css';

interface Props {
    value: number;
}

export default function CriticalKPI({ value }: Props) {
    return (
        <div className={styles.kpiCard}>
            <div className={styles.kpiIcon}><TrendingUp size={20} /></div>
            <div className={styles.kpiContent}>
                <div className={styles.kpiValue}>{value}</div>
                <div className={styles.kpiLabel}>Critical</div>
            </div>
        </div>
    );
}
