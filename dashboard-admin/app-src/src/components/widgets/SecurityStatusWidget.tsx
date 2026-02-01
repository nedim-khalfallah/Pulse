'use client';

import { ShieldCheck, AlertTriangle, ShieldAlert } from 'lucide-react';

export default function SecurityStatusWidget() {
    // Mock status logic
    const status: 'secure' | 'degraded' | 'critical' = 'degraded';

    const config = {
        secure: {
            color: 'var(--status-success)',
            bg: 'rgba(34, 197, 94, 0.1)',
            icon: ShieldCheck,
            text: 'System Secure',
            subtext: 'All defenses operational. No critical threats.'
        },
        degraded: {
            color: 'var(--status-warning)',
            bg: 'rgba(234, 179, 8, 0.1)',
            icon: AlertTriangle,
            text: 'System Degraded',
            subtext: '2 sensors unreachable. Monitoring active.'
        },
        critical: {
            color: 'var(--status-critical)',
            bg: 'rgba(239, 68, 68, 0.1)',
            icon: ShieldAlert,
            text: 'Under Attack',
            subtext: 'Multiple critical vectors detected. Action required.'
        }
    };

    const current = config[status];
    const Icon = current.icon;

    return (
        <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            padding: '1rem',
            textAlign: 'center'
        }}>
            <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: current.bg,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '1rem',
                color: current.color
            }}>
                <Icon size={32} />
            </div>

            <h2 style={{
                fontSize: '1.5rem',
                fontWeight: 600,
                color: current.color,
                marginBottom: '0.5rem'
            }}>
                {current.text}
            </h2>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', maxWidth: '80%' }}>
                {current.subtext}
            </p>
        </div>
    );
}
