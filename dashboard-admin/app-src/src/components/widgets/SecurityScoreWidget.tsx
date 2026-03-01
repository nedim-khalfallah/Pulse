'use client';

import { Shield } from 'lucide-react';
import { ResponsiveContainer, RadialBarChart, RadialBar, PolarAngleAxis } from 'recharts';
import styles from '@/app/page.module.css';

export default function SecurityScoreWidget() {
    const score = 78;
    const data = [{ name: 'score', value: score, fill: score > 80 ? '#10B981' : score > 60 ? '#F59E0B' : '#EF4444' }];

    return (
        <div className={styles.coolCard} style={{ alignItems: 'center', justifyContent: 'center' }}>
            <h3 className={styles.coolCardTitle} style={{ position: 'absolute', top: '1.5rem', left: '1.5rem' }}>Security Score</h3>
            <div style={{ position: 'relative', width: '200px', height: '200px' }}>
                <ResponsiveContainer width="100%" height="100%">
                    <RadialBarChart innerRadius="80%" outerRadius="100%" barSize={10} data={data} startAngle={90} endAngle={-270}>
                        <PolarAngleAxis type="number" domain={[0, 100]} angleAxisId={0} tick={false} />
                        <RadialBar background dataKey="value" cornerRadius={10} />
                    </RadialBarChart>
                </ResponsiveContainer>
                <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                    <Shield size={32} style={{ color: data[0].fill, marginBottom: '0.5rem' }} />
                    <span style={{ fontSize: '2.5rem', fontWeight: 'bold', color: 'var(--text-primary)', lineHeight: 1 }}>{score}</span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Good</span>
                </div>
            </div>
        </div>
    );
}
