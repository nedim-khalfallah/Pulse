'use client';

import { useState } from 'react';
import { LayoutGrid, Table as TableIcon, Clock, Eye, Check, X as XIcon } from 'lucide-react';
import { getAlerts } from '@/lib/mock-data';
import Badge from '@/components/ui/Badge';
import Table from '@/components/ui/Table';
import AlertModal from '@/components/ui/AlertModal';
import { Alert } from '@/lib/types';
import styles from './alerts.module.css';

export default function AlertsPage() {
    const [severityFilter, setSeverityFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
    const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);

    const { alerts, total } = getAlerts({
        severity: severityFilter,
        status: statusFilter,
        page: 1,
        pageSize: 50,
    });

    const tableColumns = [
        {
            key: 'timestamp',
            label: 'Time',
            sortable: true,
            render: (alert: Alert) => new Date(alert.timestamp).toLocaleString(),
        },
        {
            key: 'severity',
            label: 'Severity',
            sortable: true,
            render: (alert: Alert) => <Badge variant={alert.severity}>{alert.severity}</Badge>,
        },
        {
            key: 'ruleName',
            label: 'Rule',
            sortable: true,
        },
        {
            key: 'sensorId',
            label: 'Sensor',
            sortable: true,
        },
        {
            key: 'status',
            label: 'Status',
            sortable: true,
            render: (alert: Alert) => <Badge variant={alert.status}>{alert.status}</Badge>,
        },
    ];

    const renderActions = (alert: Alert) => (
        <div className={styles.actionButtons}>
            <button
                className={styles.actionBtn}
                onClick={() => setSelectedAlert(alert)}
                title="View Details"
            >
                <Eye size={14} />
            </button>
            <button className={styles.actionBtn} title="Acknowledge">
                <Check size={14} />
            </button>
            <button className={styles.actionBtn} title="Dismiss">
                <XIcon size={14} />
            </button>
        </div>
    );

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>Security Alerts</h1>
                    <p className={styles.subtitle}>Monitor and respond to security events</p>
                </div>
                <div className={styles.viewToggle}>
                    <button
                        className={`${styles.toggleBtn} ${viewMode === 'card' ? styles.active : ''}`}
                        onClick={() => setViewMode('card')}
                    >
                        <LayoutGrid size={16} />
                        Cards
                    </button>
                    <button
                        className={`${styles.toggleBtn} ${viewMode === 'table' ? styles.active : ''}`}
                        onClick={() => setViewMode('table')}
                    >
                        <TableIcon size={16} />
                        Table
                    </button>
                </div>
            </div>

            <div className={styles.filters}>
                <select
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value)}
                    className={styles.filter}
                >
                    <option value="all">All Severities</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                </select>

                <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className={styles.filter}
                >
                    <option value="all">All Statuses</option>
                    <option value="new">New</option>
                    <option value="acknowledged">Acknowledged</option>
                    <option value="dismissed">Dismissed</option>
                </select>

                <div className={styles.count}>
                    {alerts.length} of {total} alerts
                </div>
            </div>

            {viewMode === 'card' ? (
                <div className={styles.alertsGrid}>
                    {alerts.map((alert) => (
                        <div key={alert.id} className={styles.alertCard} onClick={() => setSelectedAlert(alert)}>
                            <div className={styles.alertHeader}>
                                <Badge variant={alert.severity}>{alert.severity}</Badge>
                                <div className={styles.alertTime}>
                                    <Clock size={12} />
                                    {new Date(alert.timestamp).toLocaleTimeString()}
                                </div>
                            </div>
                            <div className={styles.alertBody}>
                                <h3 className={styles.alertTitle}>{alert.ruleName}</h3>
                                <p className={styles.alertDescription}>{alert.ruleDescription}</p>
                            </div>
                            <div className={styles.alertFooter}>
                                <span className={styles.alertSensor}>{alert.sensorId}</span>
                                <span className={`${styles.alertStatus} ${styles[alert.status]}`}>
                                    {alert.status}
                                </span>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <Table
                    data={alerts}
                    columns={tableColumns}
                    onRowClick={(alert) => setSelectedAlert(alert)}
                    actions={renderActions}
                />
            )}

            <AlertModal
                alert={selectedAlert!}
                isOpen={!!selectedAlert}
                onClose={() => setSelectedAlert(null)}
            />
        </div>
    );
}
