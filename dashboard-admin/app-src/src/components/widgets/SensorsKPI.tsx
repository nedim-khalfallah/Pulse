import { Radio } from 'lucide-react';
import styles from '@/app/page.module.css';

interface Props {
    active: number;
    total: number;
}

export default function SensorsKPI({ active, total }: Props) {
    return (
        <div className={styles.kpiCard}>
            <div className={styles.kpiIcon}><Radio size={20} /></div>
            <div className={styles.kpiContent}>
                <div className={styles.kpiValue}>{active}/{total}</div>
                <div className={styles.kpiLabel}>Sensors</div>
            </div>
        </div>
    );
}
