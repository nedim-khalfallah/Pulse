'use client';

import { motion } from 'framer-motion';
import { CheckCircle, AlertTriangle, XCircle } from 'lucide-react';
import { SystemStatusItem } from '@/lib/types';
import styles from './SystemStatus.module.css';

interface SystemStatusProps {
    items: SystemStatusItem[];
}

export default function SystemStatus({ items }: SystemStatusProps) {
    const getStatusIcon = (status: SystemStatusItem['status']) => {
        switch (status) {
            case 'operational':
                return <CheckCircle size={16} className={styles.iconOperational} />;
            case 'degraded':
                return <AlertTriangle size={16} className={styles.iconDegraded} />;
            case 'down':
                return <XCircle size={16} className={styles.iconDown} />;
        }
    };

    const getStatusText = (status: SystemStatusItem['status']) => {
        switch (status) {
            case 'operational':
                return 'Operational';
            case 'degraded':
                return 'Degraded';
            case 'down':
                return 'Down';
        }
    };

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: 0.1 }}
            className={styles.container}
        >
            <h3 className={styles.title}>System Status</h3>
            <div className={styles.list}>
                {items.map((item, index) => (
                    <motion.div
                        key={item.name}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.15, delay: 0.05 * index }}
                        className={styles.item}
                    >
                        <div className={styles.statusIcon}>
                            {getStatusIcon(item.status)}
                        </div>
                        <div className={styles.info}>
                            <span className={styles.name}>{item.name}</span>
                            <span className={`${styles.status} ${styles[item.status]}`}>
                                {getStatusText(item.status)}
                            </span>
                        </div>
                    </motion.div>
                ))}
            </div>
        </motion.div>
    );
}
