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
                            {/* Brand: Sage fill */}
                            <stop offset="5%"  stopColor="#67C090" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#67C090" stopOpacity={0} />
                        </linearGradient>
                    </defs>
                    <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--chart-grid)"
                        vertical={false}
                    />
                    <XAxis
                        dataKey="time"
                        tick={{ fontSize: 12, fill: 'var(--chart-axis)', fontFamily: 'var(--font-data)' }}
                        axisLine={false} tickLine={false}
                    />
                    <YAxis
                        tick={{ fontSize: 12, fill: 'var(--chart-axis)', fontFamily: 'var(--font-data)' }}
                        axisLine={false} tickLine={false}
                    />
                    <Tooltip
                        contentStyle={{
                            background: 'var(--chart-tooltip-bg)',
                            border: '1px solid var(--border-primary)',
                            borderRadius: 'var(--radius-sm)',
                            fontSize: '13px',
                            fontFamily: 'var(--font-data)',
                            color: 'var(--chart-tooltip-text)',
                        }}
                    />
                    {/* Brand: Sage stroke */}
                    <Area
                        type="monotone"
                        dataKey="alerts"
                        stroke="#67C090"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#alertGradient)"
                    />
                </AreaChart>
            </ResponsiveContainer>
        </div>
    );
}
