'use client';

import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

interface RealtimeChartsProps {
    data: any[];
}

export default function RealtimeCharts({ data }: RealtimeChartsProps) {
    return (
        <div style={{ width: '100%', height: '100%' }}>

            {/* Events Volume */}
            <div style={{ marginBottom: '2rem' }}>
                <h3 style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>Event Volume (Events/s)</h3>
                <div style={{ height: '240px', width: '100%' }}>
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                        <AreaChart data={data}>
                            <defs>
                                <linearGradient id="colorEvent" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="var(--text-primary)" stopOpacity={0.1} />
                                    <stop offset="95%" stopColor="var(--text-primary)" stopOpacity={0} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                            <XAxis
                                dataKey="time"
                                stroke="var(--text-tertiary)"
                                fontSize={12}
                                tickLine={false}
                                axisLine={false}
                            />
                            <YAxis
                                stroke="var(--text-tertiary)"
                                fontSize={12}
                                tickLine={false}
                                axisLine={false}
                            />
                            <Tooltip
                                contentStyle={{
                                    backgroundColor: 'var(--bg-secondary)',
                                    border: '1px solid var(--border-subtle)',
                                    borderRadius: '8px'
                                }}
                            />
                            <Area
                                type="monotone"
                                dataKey="value"
                                stroke="var(--text-primary)"
                                fillOpacity={1}
                                fill="url(#colorEvent)"
                                strokeWidth={2}
                                isAnimationActive={false} // Enhance realtime feel
                            />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* Simulated Packet Throughput */}
            <div>
                <h3 style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>Network Throughput (MB/s)</h3>
                <div style={{ height: '200px', width: '100%' }}>
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                        <AreaChart data={data}>
                            <defs>
                                <linearGradient id="colorNet" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="var(--status-success)" stopOpacity={0.1} />
                                    <stop offset="95%" stopColor="var(--status-success)" stopOpacity={0} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                            <XAxis hide />
                            <YAxis
                                stroke="var(--text-tertiary)"
                                fontSize={12}
                                tickLine={false}
                                axisLine={false}
                            />
                            <Tooltip
                                contentStyle={{
                                    backgroundColor: 'var(--bg-secondary)',
                                    border: '1px solid var(--border-subtle)',
                                    borderRadius: '8px'
                                }}
                            />
                            <Area
                                type="monotone"
                                dataKey="throughput"
                                stroke="var(--status-success)"
                                fillOpacity={1}
                                fill="url(#colorNet)"
                                strokeWidth={2}
                                isAnimationActive={false}
                            />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
            </div>

        </div>
    );
}
