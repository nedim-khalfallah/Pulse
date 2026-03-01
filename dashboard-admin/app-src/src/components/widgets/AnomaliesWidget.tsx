'use client';

import { Activity } from 'lucide-react';

export default function AnomaliesWidget() {
    const score = 78; // 0-100 anomaly score
    const isHigh = score > 70;

    return (
        <div style={{
            height: '100%',
            padding: '1rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center'
        }}>
            <div style={{ position: 'relative', width: '120px', height: '120px', marginBottom: '1rem' }}>
                <svg width="120" height="120" viewBox="0 0 120 120">
                    <circle cx="60" cy="60" r="54" fill="none" stroke="var(--bg-tertiary)" strokeWidth="12" />
                    <circle
                        cx="60" cy="60" r="54"
                        fill="none"
                        stroke={isHigh ? 'var(--status-warning)' : 'var(--status-success)'}
                        strokeWidth="12"
                        strokeDasharray={339.292}
                        strokeDashoffset={339.292 * (1 - score / 100)}
                        transform="rotate(-90 60 60)"
                        style={{ transition: 'stroke-dashoffset 1s ease-out' }}
                    />
                </svg>
                <div style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center'
                }}>
                    <span style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text-primary)' }}>{score}</span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>SCORE</span>
                </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                <Activity size={16} color={isHigh ? 'var(--status-warning)' : 'var(--status-success)'} />
                <span style={{ fontWeight: 600, color: isHigh ? 'var(--status-warning)' : 'var(--status-success)' }}>
                    {isHigh ? 'Unusual Activity' : 'Normal Behavior'}
                </span>
            </div>

            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                {isHigh
                    ? "Higher score indicates potential undetected threats or misconfigurations."
                    : "System behavior matches expected baseline patterns."}
            </p>
        </div>
    );
}
