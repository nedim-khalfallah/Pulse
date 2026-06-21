// VetraGuard Admin Dashboard - Badge Component

import React from 'react';
import styles from './Badge.module.css';

export type BadgeVariant = 'critical' | 'high' | 'medium' | 'low' | 'online' | 'offline' | 'degraded' | 'default' | 'new' | 'needs_review' | 'acknowledged' | 'dismissed' | 'warning' | 'active' | 'inactive';

interface BadgeProps {
    children: React.ReactNode;
    variant?: BadgeVariant;
    className?: string;
}

export default function Badge({ children, variant = 'default', className = '' }: BadgeProps) {
    return (
        <span className={`${styles.badge} ${styles[variant]} ${className}`}>
            {children}
        </span>
    );
}
