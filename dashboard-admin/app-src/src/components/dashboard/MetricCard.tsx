'use client';

import { motion } from 'framer-motion';
import styles from './MetricCard.module.css';

interface MetricCardProps {
    label: string;
    value: string | number;
    change?: string;
    variant?: 'default' | 'critical' | 'warning' | 'success';
    icon?: React.ReactNode;
}

export default function MetricCard({
    label,
    value,
    change,
    variant = 'default',
    icon,
}: MetricCardProps) {
    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className={`${styles.card} ${styles[variant]}`}
        >
            <div className={styles.header}>
                <span className={styles.label}>{label}</span>
                {icon && <span className={styles.icon}>{icon}</span>}
            </div>
            <div className={styles.value}>{typeof value === 'number' ? value.toLocaleString() : value}</div>
            {change && <div className={styles.change}>{change}</div>}
        </motion.div>
    );
}
