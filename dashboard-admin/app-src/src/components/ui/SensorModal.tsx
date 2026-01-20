'use client';

import { X, Server, Wifi, Activity, Clock, Shield } from 'lucide-react';
import { useEffect } from 'react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import styles from './SensorModal.module.css';
import { Sensor } from '@/lib/types';
import Badge from './Badge';

interface SensorModalProps {
    sensor: Sensor;
    isOpen: boolean;
    onClose: () => void;
}

// Generate mock traffic data for the chart
const generateTrafficData = () => {
    return Array.from({ length: 24 }, (_, i) => ({
        time: `${i}:00`,
        traffic: Math.floor(Math.random() * 100) + 20,
    }));
};

export default function SensorModal({ sensor, isOpen, onClose }: SensorModalProps) {
    const trafficData = generateTrafficData();

    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = 'unset';
        }
        return () => {
            document.body.style.overflow = 'unset';
        };
    }, [isOpen]);

    if (!isOpen) return null;

    return (
        <div className={styles.overlay} onClick={onClose}>
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                <div className={styles.header}>
                    <div className={styles.titleSection}>
                        <div className={styles.iconBox}>
                            {sensor.type === 'host' ? <Server size={24} /> : <Wifi size={24} />}
                        </div>
                        <div>
                            <h2 className={styles.title}>{sensor.hostname}</h2>
                            <p className={styles.subtitle}>{sensor.id}</p>
                        </div>
                    </div>
                    <button className={styles.closeBtn} onClick={onClose}>
                        <X size={20} />
                    </button>
                </div>

                <div className={styles.content}>
                    {/* Status & Metrics */}
                    <div className={styles.grid}>
                        <div className={styles.card}>
                            <span className={styles.label}>Status</span>
                            <div className={styles.valueWrapper}>
                                <Badge variant={sensor.status}>{sensor.status}</Badge>
                            </div>
                        </div>
                        <div className={styles.card}>
                            <span className={styles.label}>OS Version</span>
                            <div className={styles.value}>{sensor.os}</div>
                            <div className={styles.subValue}>v{sensor.version}</div>
                        </div>
                        <div className={styles.card}>
                            <span className={styles.label}>Events Today</span>
                            <div className={styles.value}>{sensor.eventsToday.toLocaleString()}</div>
                        </div>
                        <div className={styles.card}>
                            <span className={styles.label}>IP Address</span>
                            <div className={styles.value}>{sensor.ipAddress}</div>
                        </div>
                    </div>

                    {/* Traffic Chart */}
                    <div className={styles.chartSection}>
                        <h3 className={styles.sectionTitle}>Real-time Traffic (24h)</h3>
                        <div className={styles.chartContainer}>
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={trafficData}>
                                    <defs>
                                        <linearGradient id="trafficGradient" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#9559F7" stopOpacity={0.3} />
                                            <stop offset="95%" stopColor="#9559F7" stopOpacity={0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" />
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
                                            border: '1px solid var(--border-medium)',
                                            borderRadius: '8px',
                                            color: 'var(--text-primary)'
                                        }}
                                    />
                                    <Area
                                        type="monotone"
                                        dataKey="traffic"
                                        stroke="#9559F7"
                                        strokeWidth={2}
                                        fillOpacity={1}
                                        fill="url(#trafficGradient)"
                                    />
                                </AreaChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    {/* Additional Info */}
                    <div className={styles.footerInfo}>
                        <div className={styles.infoItem}>
                            <Clock size={14} />
                            Last Heartbeat: {new Date(sensor.lastHeartbeat).toLocaleString()}
                        </div>
                        <div className={styles.infoItem}>
                            <Shield size={14} />
                            Avg Batch Size: {sensor.avgBatchSize} events
                        </div>
                    </div>
                </div>

                <div className={styles.actions}>
                    <button className="btn btn-secondary" onClick={onClose}>Close</button>
                    <button className="btn btn-primary">Restart Agent</button>
                </div>
            </div>
        </div>
    );
}
