export interface Notification {
    id: string;
    type: 'info' | 'alert' | 'update' | 'reminder';
    title: string;
    message: string;
    timestamp: Date;
    read: boolean;
    priority?: 'low' | 'medium' | 'high';
}

export const mockNotifications: Notification[] = [
    {
        id: 'n1',
        type: 'alert',
        title: 'High Priority Alert',
        message: 'Suspicious outbound traffic detected on Host-004',
        timestamp: new Date(Date.now() - 10 * 60 * 1000), // 10 mins ago
        read: false,
        priority: 'high'
    },
    {
        id: 'n2',
        type: 'update',
        title: 'System Update',
        message: 'Detection Engine v2.4.1 update completed successfully',
        timestamp: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2 hours ago
        read: false,
        priority: 'low'
    },
    {
        id: 'n3',
        type: 'reminder',
        title: 'Log Review Reminder',
        message: 'Weekly improved log analysis pending for Network-Sensor-01',
        timestamp: new Date(Date.now() - 4 * 60 * 60 * 1000), // 4 hours ago
        read: true,
        priority: 'medium'
    },
    {
        id: 'n4',
        type: 'info',
        title: 'Report Ready',
        message: 'Daily Security Summary is ready for review',
        timestamp: new Date(Date.now() - 24 * 60 * 60 * 1000), // 1 day ago
        read: true,
        priority: 'low'
    },
    {
        id: 'n5',
        type: 'reminder',
        title: 'System Maintenance',
        message: 'Scheduled maintenance for DB-02 in 48 hours',
        timestamp: new Date(Date.now() - 25 * 60 * 60 * 1000), // 1 day ago
        read: true,
        priority: 'low'
    }
];
