'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Bell, Info, AlertTriangle, CheckCircle, Clock, Settings, X } from 'lucide-react';
import { Alert } from '@/lib/types';
import styles from './NotificationsMenu.module.css';

interface NotificationItem extends Alert {
    read?: boolean;
    type: 'alert' | 'info' | 'update';
}

export default function NotificationsMenu({ onClose, onMarkRead }: { onClose: () => void, onMarkRead?: () => void }) {
    const [notifications, setNotifications] = useState<NotificationItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [activeTab, setActiveTab] = useState<'all' | 'critical'>('all');
    const [isMarking, setIsMarking] = useState(false);

    useEffect(() => {
        async function fetchNotifications() {
            try {
                const { alertsService } = await import('@/lib/api-services');
                const response = await alertsService.getAlerts({
                    page: 1,
                    pageSize: 10
                });

                // Map alerts to notifications
                // Status 'new' -> unread
                const mapped: NotificationItem[] = response.alerts.map(alert => ({
                    ...alert,
                    read: alert.status !== 'new',
                    type: ['critical', 'high'].includes(alert.severity) ? 'alert' : 'info'
                }));

                setNotifications(mapped);
            } catch (error) {
                console.error('Failed to fetch notifications:', error);
            } finally {
                setIsLoading(false);
            }
        }
        fetchNotifications();
    }, []);

    const markAllRead = async () => {
        // Find unread alerts (status 'new')
        const unread = notifications.filter(n => !n.read);
        if (unread.length === 0) return;

        setIsMarking(true);
        try {
            const { alertsService } = await import('@/lib/api-services');

            // Execute updates in parallel
            await Promise.all(unread.map(alert =>
                alertsService.updateAlertStatus(alert.id, 'acknowledged', 'Marked read from notifications')
            ));

            // Update local state
            setNotifications(prev => prev.map(n => ({ ...n, read: true })));

            // Trigger badge refresh
            if (onMarkRead) onMarkRead();

        } catch (error) {
            console.error('Failed to mark all read:', error);
        } finally {
            setIsMarking(false);
        }
    };

    const deleteNotification = (id: string) => {
        setNotifications(prev => prev.filter(n => n.id !== id));
    };

    const getIcon = (type: string) => {
        switch (type) {
            case 'alert': return <AlertTriangle size={16} className={styles.iconAlert} />;
            case 'update': return <CheckCircle size={16} className={styles.iconSuccess} />;
            default: return <Info size={16} className={styles.iconInfo} />;
        }
    };

    const filteredNotifications = activeTab === 'all'
        ? notifications
        : notifications.filter(n => n.severity === 'critical');

    return (
        <div className={styles.menuContainer}>
            <div className={styles.header}>
                <div className={styles.headerTop}>
                    <h3>Recent Alerts</h3>
                    {notifications.some(n => !n.read) && (
                        <button className={styles.markReadBtn} onClick={markAllRead} disabled={isMarking}>
                            {isMarking ? 'Marking...' : 'Mark all available read'}
                        </button>
                    )}
                </div>
                <div className={styles.tabs}>
                    <button
                        className={`${styles.tab} ${activeTab === 'all' ? styles.activeTab : ''}`}
                        onClick={() => setActiveTab('all')}
                    >
                        All
                    </button>
                    <button
                        className={`${styles.tab} ${activeTab === 'critical' ? styles.activeTab : ''}`}
                        onClick={() => setActiveTab('critical')}
                    >
                        Critical Only
                    </button>
                </div>
            </div>

            <div className={styles.list}>
                {isLoading ? (
                    <div className={styles.emptyState}><p>Loading alerts...</p></div>
                ) : filteredNotifications.length === 0 ? (
                    <div className={styles.emptyState}>
                        <Bell size={24} />
                        <p>No recent alerts</p>
                    </div>
                ) : (
                    filteredNotifications.map(notification => (
                        <div key={notification.id} className={`${styles.item} ${!notification.read ? styles.unread : ''}`}>
                            <div className={styles.iconWrapper}>
                                {getIcon(notification.type)}
                            </div>
                            <div className={styles.content}>
                                <div className={styles.itemHeader}>
                                    <span className={styles.itemTitle}>{notification.ruleName}</span>
                                    <span className={styles.timeBg}>
                                        {new Date(notification.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                </div>
                                <p className={styles.message}>{notification.ruleDescription || 'No description'}</p>
                            </div>
                            <button
                                className={styles.deleteBtn}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    deleteNotification(notification.id);
                                }}
                            >
                                <X size={14} />
                            </button>
                        </div>
                    ))
                )}
            </div>

            <div className={styles.footer}>
                <Link href="/alerts" className={styles.viewAllBtn} onClick={onClose}>
                    <span>View All Alerts</span>
                </Link>
                <Link href="/settings/notifications" className={styles.settingsBtn} title="Notification Settings" onClick={onClose}>
                    <Settings size={16} />
                </Link>
            </div>
        </div>
    );
}
