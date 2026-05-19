'use client';

import { useState, useEffect } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { alertsService } from '@/lib/api-services';
import { Alert } from '@/lib/types';
import styles from '@/app/page.module.css';

export default function TrafficChartWidget() {
    const [trafficData, setTrafficData] = useState<{ time: string; alerts: number }[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let isMounted = true;
        async function fetchTraffic() {
            try {
                // Fetch up to 100 recent alerts to aggregate
                const response = await alertsService.getAlerts({ pageSize: 100 });
                const alertsList = response.alerts || [];

                if (isMounted) {
                    // Generate 12 hourly buckets representing the last 12 hours
                    const now = new Date();
                    const buckets = Array.from({ length: 12 }, (_, i) => {
                        const d = new Date(now.getTime() - (11 - i) * 60 * 60 * 1000);
                        const hourStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
                        return {
                            time: hourStr,
                            alerts: 0,
                            keyHour: d.getHours(),
                            keyDate: d.getDate()
                        };
                    });

                    // Aggregate alerts into the buckets
                    alertsList.forEach((alert: Alert) => {
                        try {
                            const alertTime = new Date(alert.timestamp);
                            const alertHour = alertTime.getHours();
                            const alertDate = alertTime.getDate();
                            
                            const bucket = buckets.find(b => b.keyHour === alertHour && b.keyDate === alertDate);
                            if (bucket) {
                                bucket.alerts += 1;
                            }
                        } catch (e) {
                            console.error('Error parsing alert timestamp in TrafficChartWidget:', e);
                        }
                    });

                    // Map to final format for chart
                    setTrafficData(buckets.map(b => ({ time: b.time, alerts: b.alerts })));
                }
            } catch (err) {
                console.error('Failed to load alert activity trend:', err);
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        }
        fetchTraffic();
        return () => {
            isMounted = false;
        };
    }, []);

    return (
        <div className={styles.trafficCard}>
            <h3 className={styles.cardTitle}>Alert Activity Trend</h3>
            {loading ? (
                <div style={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
                    Loading trend...
                </div>
            ) : (
                <ResponsiveContainer width="100%" height={200}>
                    <AreaChart data={trafficData}>
                        <defs>
                            <linearGradient id="alertGradient" x1="0" y1="0" x2="0" y2="1">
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
            )}
        </div>
    );
}
