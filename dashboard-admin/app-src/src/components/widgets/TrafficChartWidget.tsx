'use client';

import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { mockAlertTrend } from '@/lib/mock-data';
import styles from '@/app/page.module.css';

export default function TrafficChartWidget() {
    const trafficData = mockAlertTrend.slice(-24).map(point => ({
        time: point.hour,
        alerts: point.count
    }));

    return (
        <div className={styles.trafficCard}>
            <h3 className={styles.cardTitle}>Alert Activity Trend</h3>
            <ResponsiveContainer width="100%" height={200}>
                <AreaChart data={trafficData}>
                    <defs>
                        <linearGradient id="alertGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="var(--text-primary)" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="var(--text-primary)" stopOpacity={0} />
                        </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="time" stroke="var(--text-tertiary)" style={{ fontSize: '0.75rem' }} axisLine={false} tickLine={false} />
                    <YAxis stroke="var(--text-tertiary)" style={{ fontSize: '0.75rem' }} axisLine={false} tickLine={false} />
                    <Tooltip
                        contentStyle={{
                            backgroundColor: 'var(--bg-secondary)',
                            border: '1px solid var(--border-medium)',
                            borderRadius: 'var(--radius-md)',
                            color: 'var(--text-primary)'
                        }}
                    />
                    <Area type="monotone" dataKey="alerts" stroke="var(--text-primary)" fillOpacity={1} fill="url(#alertGradient)" strokeWidth={2} />
                </AreaChart>
            </ResponsiveContainer>
        </div>
    );
}
