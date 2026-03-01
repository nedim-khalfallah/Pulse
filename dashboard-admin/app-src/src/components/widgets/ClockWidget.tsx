'use client';

import { useState, useEffect } from 'react';
import { Clock } from 'lucide-react';
import styles from '@/app/page.module.css';

export default function ClockWidget() {
    const [time, setTime] = useState<Date | null>(null);

    useEffect(() => {
        setTime(new Date());
        const interval = setInterval(() => setTime(new Date()), 1000);
        return () => clearInterval(interval);
    }, []);

    if (!time) return null;

    return (
        <div className={styles.coolCard} style={{ justifyContent: 'center', alignItems: 'center', minHeight: '160px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                <Clock size={24} style={{ color: 'var(--text-tertiary)' }} />
                <div style={{ fontSize: '2.5rem', fontWeight: 'bold', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                    {time.toLocaleTimeString([], { hour12: false })}
                </div>
                <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                    {time.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                </div>
            </div>
        </div>
    );
}
