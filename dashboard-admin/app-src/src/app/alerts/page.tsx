'use client';

import { useState, useEffect } from 'react';
import { LayoutGrid, Table as TableIcon, Clock, Eye, Check, X as XIcon } from 'lucide-react';
import { alertsService } from '@/lib/api-services';
import Badge from '@/components/ui/Badge';
import Table from '@/components/ui/Table';
import AlertModal from '@/components/ui/AlertModal';
import { Alert } from '@/lib/types';
import { useTranslation } from '@/i18n/provider';
import styles from './alerts.module.css';

export default function AlertsPage() {
    const [severityFilter, setSeverityFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
    const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);
    const [alerts, setAlerts] = useState<Alert[]>([]);
    const [total, setTotal] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const { t } = useTranslation();

    // Fetch alerts from backend
    useEffect(() => {
        async function fetchAlerts() {
            try {
                setIsLoading(true);
                const response = await alertsService.getAlerts({
                    severity: severityFilter !== 'all' ? severityFilter : undefined,
                    state: statusFilter !== 'all' ? statusFilter : undefined,
                });
                setAlerts(response.alerts);
                setTotal(response.total);
            } catch (error) {
                console.error('Failed to fetch alerts:', error);
                // Fallback to mock data
                const { getAlerts } = await import('@/lib/mock-data');
                const mockData = getAlerts({ severity: severityFilter, status: statusFilter });
                setAlerts(mockData.alerts);
                setTotal(mockData.total);
            } finally {
                setIsLoading(false);
            }
        }
        fetchAlerts();
    }, [severityFilter, statusFilter]);

    const tableColumns = [
        {
            key: 'timestamp',
            label: t('alerts.table.time'),
            sortable: true,
            render: (alert: Alert) => new Date(alert.timestamp).toLocaleString(),
        },
        {
            key: 'severity',
            label: t('alerts.table.severity'),
            sortable: true,
            render: (alert: Alert) => <Badge variant={alert.severity}>{t(`alerts.severity.${alert.severity}`)}</Badge>,
        },
        {
            key: 'ruleName',
            label: t('alerts.table.rule'),
            sortable: true,
        },
        {
            key: 'sensorId',
            label: t('alerts.table.sensor'),
            sortable: true,
        },
        {
            key: 'status',
            label: t('alerts.table.status'),
            sortable: true,
            render: (alert: Alert) => <Badge variant={alert.status}>{t(`alerts.status.${alert.status}`)}</Badge>,
        },
    ];

    const renderActions = (alert: Alert) => (
        <div className={styles.actionButtons}>
            <button
                className={styles.actionBtn}
                onClick={() => setSelectedAlert(alert)}
                title={t('alerts.actions.viewDetails')}
            >
                <Eye size={14} />
            </button>
            <button className={styles.actionBtn} title={t('alerts.actions.acknowledge')}>
                <Check size={14} />
            </button>
            <button className={styles.actionBtn} title={t('alerts.actions.dismiss')}>
                <XIcon size={14} />
            </button>
        </div>
    );

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>{t('alerts.title')}</h1>
                    <p className={styles.subtitle}>{t('alerts.subtitle')}</p>
                </div>
                <div className={styles.viewToggle}>
                    <button
                        className={`${styles.toggleBtn} ${viewMode === 'card' ? styles.active : ''}`}
                        onClick={() => setViewMode('card')}
                    >
                        <LayoutGrid size={16} />
                        {t('alerts.viewCards')}
                    </button>
                    <button
                        className={`${styles.toggleBtn} ${viewMode === 'table' ? styles.active : ''}`}
                        onClick={() => setViewMode('table')}
                    >
                        <TableIcon size={16} />
                        {t('alerts.viewTable')}
                    </button>
                </div>
            </div>

            <div className={styles.filters}>
                <select
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value)}
                    className={styles.filter}
                >
                    <option value="all">{t('alerts.allSeverities')}</option>
                    <option value="critical">{t('alerts.severity.critical')}</option>
                    <option value="high">{t('alerts.severity.high')}</option>
                    <option value="medium">{t('alerts.severity.medium')}</option>
                    <option value="low">{t('alerts.severity.low')}</option>
                </select>

                <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className={styles.filter}
                >
                    <option value="all">{t('alerts.allStatuses')}</option>
                    <option value="new">{t('alerts.status.new')}</option>
                    <option value="acknowledged">{t('alerts.status.acknowledged')}</option>
                    <option value="dismissed">{t('alerts.status.dismissed')}</option>
                </select>

                <div className={styles.count}>
                    {t('alerts.count', { count: alerts.length.toString(), total: total.toString() })}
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
