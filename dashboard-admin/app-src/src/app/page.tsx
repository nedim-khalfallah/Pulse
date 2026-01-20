'use client';

import { useState } from 'react';
import { TrendingUp, AlertTriangle, Radio, Activity, ArrowRight, Shield, Globe } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { mockDashboardMetrics, mockAlerts, mockSensors, mockAlertTrend } from '@/lib/mock-data';
import styles from './page.module.css';
import Link from 'next/link';

export default function DashboardPage() {
  const metrics = mockDashboardMetrics;

  // Alert classification data for donut chart
  const alertData = [
    { name: 'Critical', value: mockAlerts.filter(a => a.severity === 'critical' && a.status === 'new').length, color: '#EF4444' },
    { name: 'High', value: mockAlerts.filter(a => a.severity === 'high' && a.status === 'new').length, color: '#F59E0B' },
    { name: 'Medium', value: mockAlerts.filter(a => a.severity === 'medium' && a.status === 'new').length, color: '#EAB308' },
    { name: 'Low', value: mockAlerts.filter(a => a.severity === 'low' && a.status === 'new').length, color: '#10B981' },
  ];

  // Calculate total alerts for donut center
  const totalNewAlerts = alertData.reduce((acc, curr) => acc + curr.value, 0);

  // Top 5 alerts
  const topAlerts = mockAlerts
    .filter(a => a.status === 'new')
    .sort((a, b) => {
      const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
      return severityOrder[a.severity] - severityOrder[b.severity];
    })
    .slice(0, 5);

  // Problem sensors
  const problemSensors = mockSensors.filter(s => s.status !== 'online');

  // Traffic data for area chart
  const trafficData = mockAlertTrend.slice(-24).map(point => ({
    time: point.hour,
    alerts: point.count
  }));

  return (
    <div className={styles.dashboard}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Security Overview</h1>
          <p className={styles.subtitle}>Real-time monitoring and threat detection</p>
        </div>
      </div>

      {/* KPIs */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <div className={styles.kpiIcon}><AlertTriangle size={20} /></div>
          <div className={styles.kpiContent}>
            <div className={styles.kpiValue}>{metrics.totalAlerts24h}</div>
            <div className={styles.kpiLabel}>Alerts (24h)</div>
          </div>
        </div>
        <div className={styles.kpiCard}>
          <div className={styles.kpiIcon}><TrendingUp size={20} /></div>
          <div className={styles.kpiContent}>
            <div className={styles.kpiValue}>{metrics.criticalAlerts}</div>
            <div className={styles.kpiLabel}>Critical</div>
          </div>
        </div>
        <div className={styles.kpiCard}>
          <div className={styles.kpiIcon}><Radio size={20} /></div>
          <div className={styles.kpiContent}>
            <div className={styles.kpiValue}>{metrics.activeSensors}/{metrics.totalSensors}</div>
            <div className={styles.kpiLabel}>Sensors</div>
          </div>
        </div>
        <div className={styles.kpiCard}>
          <div className={styles.kpiIcon}><Activity size={20} /></div>
          <div className={styles.kpiContent}>
            <div className={styles.kpiValue}>{(metrics.eventsToday / 1000).toFixed(1)}k</div>
            <div className={styles.kpiLabel}>Events</div>
          </div>
        </div>
      </div>

      {/* Traffic Chart */}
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

      {/* Main Grid: 3 Cool Cards */}
      <div className={styles.mainGrid}>

        {/* 1. Alert Distribution (Interactive Donut) */}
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

        {/* 2. Priority Alerts (Clickable List with Pulse) */}
        <div className={styles.coolCard}>
          <div className={styles.coolCardHeader}>
            <h3 className={styles.coolCardTitle}>Priority Threats</h3>
            <Link href="/alerts" className={styles.viewAllLink}>
              View All <ArrowRight size={14} />
            </Link>
          </div>
          <div className={styles.alertsList}>
            {topAlerts.map((alert, index) => (
              <div key={alert.id} className={styles.alertItem}>
                <div className={`${styles.pulseDot} ${styles[alert.severity]}`} />
                <div className={styles.alertContent}>
                  <div className={styles.alertName}>{alert.ruleName}</div>
                  <div className={styles.alertMeta}>
                    {alert.sensorId} • {new Date(alert.timestamp).toLocaleTimeString()}
                  </div>
                </div>
                <div className={styles.alertTag}>{alert.severity}</div>
              </div>
            ))}
          </div>
        </div>

        {/* 3. Sensors Attention (Interactive List) */}
        <div className={styles.coolCard}>
          <div className={styles.coolCardHeader}>
            <h3 className={styles.coolCardTitle}>Network Health</h3>
            <Globe size={16} className={styles.cardIcon} />
          </div>

          {problemSensors.length === 0 ? (
            <div className={styles.healthyState}>
              <div className={styles.healthyIcon}>
                <Shield size={32} />
              </div>
              <p>All Systems Nominal</p>
              <span className={styles.healthySub}>No degraded sensors</span>
            </div>
          ) : (
            <div className={styles.sensorsList}>
              {problemSensors.map(sensor => (
                <div key={sensor.id} className={styles.sensorItem}>
                  <div className={styles.sensorIconWrapper}>
                    <Activity size={16} />
                  </div>
                  <div className={styles.sensorContent}>
                    <div className={styles.sensorName}>{sensor.hostname}</div>
                    <div className={styles.sensorMeta}>{sensor.ipAddress}</div>
                  </div>
                  <span className={`${styles.statusBadge} ${styles[sensor.status]}`}>
                    {sensor.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
