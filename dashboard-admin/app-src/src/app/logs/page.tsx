'use client';

import { useState, useEffect } from 'react';
import { FileText, Eye, Download, Trash2, List, Table as TableIcon } from 'lucide-react';
import Table from '@/components/ui/Table';
import Badge from '@/components/ui/Badge';
import { getLogs } from '@/lib/mock-data';
import { SystemLog } from '@/lib/types';
import styles from './logs.module.css';

export default function LogsPage() {
    const [viewMode, setViewMode] = useState<'list' | 'table'>('table');
    const [levelFilter, setLevelFilter] = useState<string>('all');
    const [componentFilter, setComponentFilter] = useState<string>('all');
    const [page, setPage] = useState(1);

    // Client-side data fetching to prevent hydration mismatch
    const [data, setData] = useState<{ logs: SystemLog[], total: number }>({ logs: [], total: 0 });
    const [isClient, setIsClient] = useState(false);

    useEffect(() => {
        setIsClient(true);

        async function fetchLogs() {
            try {
                const { logsService } = await import('@/lib/api-services');
                const result = await logsService.getSystemLogs({
                    level: levelFilter !== 'all' ? levelFilter : undefined,
                    component: componentFilter !== 'all' ? componentFilter : undefined,
                    limit: 100,
                });

                // Map system logs to SystemLog format
                const mappedLogs = result.items.map((log: any) => ({
                    id: log.id.toString(),
                    timestamp: log.createdAt,
                    level: log.level,
                    component: log.component,
                    message: log.message,
                    details: log.context ? JSON.stringify(log.context, null, 2) : log.stackTrace || '',
                }));

                setData({ logs: mappedLogs, total: result.total });
            } catch (error) {
                console.error('Failed to fetch system logs:', error);
                // Fallback to mock data if API fails
                const result = getLogs({
                    level: levelFilter,
                    component: componentFilter,
                    page,
                    pageSize: 50,
                });
                setData(result);
            }
        }

        fetchLogs();
    }, [levelFilter, componentFilter, page]);

    const { logs, total } = data;

    const columns = [
        {
            key: 'timestamp',
            label: 'Time',
            sortable: true,
            render: (log: SystemLog) => (
                <span className={styles.timestamp}>
                    {new Date(log.timestamp).toLocaleTimeString()}
                </span>
            ),
        },
        {
            key: 'level',
            label: 'Level',
            sortable: true,
            render: (log: SystemLog) => {
                const variant = log.level === 'error' ? 'critical' : log.level === 'warn' ? 'medium' : 'default';
                return <Badge variant={variant}>{log.level}</Badge>;
            },
        },
        {
            key: 'component',
            label: 'Component',
            sortable: true,
            render: (log: SystemLog) => <span className={styles.component}>{log.component}</span>,
        },
        {
            key: 'message',
            label: 'Message',
            render: (log: SystemLog) => (
                <div className={styles.messageContent}>
                    <div className={styles.messageText}>{log.message}</div>
                    {log.details && <div className={styles.messageDetails}>{log.details}</div>}
                </div>
            ),
        },
    ];

    // Prevent hydration mismatch by rendering empty or loading state initially
    if (!isClient) {
        return <div className={styles.page}><div className={styles.header}><h1>Loading...</h1></div></div>;
    }

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>System Logs</h1>
                    <p className={styles.subtitle}>System events and operational history</p>
                </div>
                <div className={styles.headerControls}>
                    <div className={styles.count}>
                        {logs.length} of {total} events
                    </div>
                    <div className={styles.viewToggle}>
                        <button
                            className={`${styles.toggleBtn} ${viewMode === 'list' ? styles.active : ''}`}
                            onClick={() => setViewMode('list')}
                        >
                            <List size={16} />
                            List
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
            </div>

            <div className={styles.filters}>
                <select
                    className={styles.filter}
                    value={levelFilter}
                    onChange={(e) => setLevelFilter(e.target.value)}
                >
                    <option value="all">All Levels</option>
                    <option value="info">Info</option>
                    <option value="warn">Warning</option>
                    <option value="error">Error</option>
                </select>

                <select
                    className={styles.filter}
                    value={componentFilter}
                    onChange={(e) => setComponentFilter(e.target.value)}
                >
                    <option value="all">All Components</option>
                    <option value="ingestion">Ingestion</option>
                    <option value="detection">Detection</option>
                    <option value="alerting">Alerting</option>
                    <option value="system">System</option>
                </select>
            </div>

            {viewMode === 'list' ? (
                <div className={styles.logsList}>
                    {logs.map((log) => (
                        <div key={log.id} className={styles.logItem}>
                            <div className={`${styles.pulseDot} ${styles[log.level]}`} />
                            <div className={styles.logContent}>
                                <div className={styles.logHeader}>
                                    <span className={styles.logComponent}>{log.component}</span>
                                    <span className={styles.logTime}>{new Date(log.timestamp).toLocaleString()}</span>
                                </div>
                                <div className={styles.logMessage}>{log.message}</div>
                                {log.details && <div className={styles.logDetails}>{log.details}</div>}
                            </div>
                            <div className={styles.actions}>
                                <button className={styles.actionBtn} title="View Details">
                                    <Eye size={16} />
                                </button>
                                <button className={styles.actionBtn} title="Archive">
                                    <Download size={16} />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <Table
                    data={logs}
                    columns={columns}
                    actions={(log) => (
                        <div className={styles.actions}>
                            <button className={styles.actionBtn} title="View Details">
                                <Eye size={14} />
                            </button>
                            <button className={styles.actionBtn} title="Archive">
                                <Download size={14} />
                            </button>
                        </div>
                    )}
                />
            )}
        </div>
    );
}
