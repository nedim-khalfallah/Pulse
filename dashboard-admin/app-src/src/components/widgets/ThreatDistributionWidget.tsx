'use client';

import { Shield } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';
import { mockAlerts } from '@/lib/mock-data';
import styles from '@/app/page.module.css';

export default function ThreatDistributionWidget() {
    const alertData = [
        { name: 'Critical', value: mockAlerts.filter(a => a.severity === 'critical' && a.status === 'new').length, color: '#EF4444' },
        { name: 'High', value: mockAlerts.filter(a => a.severity === 'high' && a.status === 'new').length, color: '#F59E0B' },
        { name: 'Medium', value: mockAlerts.filter(a => a.severity === 'medium' && a.status === 'new').length, color: '#EAB308' },
        { name: 'Low', value: mockAlerts.filter(a => a.severity === 'low' && a.status === 'new').length, color: '#10B981' },
    ];

    const totalNewAlerts = alertData.reduce((acc, curr) => acc + curr.value, 0);

    return (
        <div className={styles.coolCard}>
            <div className={styles.coolCardHeader}>
                <h3 className={styles.coolCardTitle}>Threat Distribution</h3>
                <Shield size={16} className={styles.cardIcon} />
            </div>
            <div className={styles.donutContainer}>
                <div className={styles.chartWrapper}>
                    <ResponsiveContainer width="100%" height={180}>
                        <PieChart>
                            <Pie
                                data={alertData}
                                cx="50%"
                                cy="50%"
                                innerRadius={65}
                                outerRadius={80}
                                paddingAngle={3}
                                dataKey="value"
                            >
                                {alertData.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={entry.color} stroke="none" />
                                ))}
                            </Pie>
                        </PieChart>
                    </ResponsiveContainer>
                    <div className={styles.donutCenter}>
                        <span className={styles.centerValue}>{totalNewAlerts}</span>
                        <span className={styles.centerLabel}>Active</span>
                    </div>
                </div>
                <div className={styles.donutLegend}>
                    {alertData.map((item, index) => (
                        <div key={index} className={styles.legendItem}>
                            <div className={styles.legendDot} style={{ background: item.color }} />
                            <span className={styles.legendLabel}>{item.name}</span>
                            <span className={styles.legendValue}>{item.value}</span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
