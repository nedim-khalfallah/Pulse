import { useState, useEffect, useRef } from 'react';
import { Activity } from 'lucide-react';
import { io, Socket } from 'socket.io-client';
import styles from '@/app/page.module.css';
import { metricsService } from '@/lib/api-services';
import { getRawApiUrl } from '@/lib/api-client';

export default function EventsKPI() {
    const [eventsCount, setEventsCount] = useState<number>(0);
    const [isLoading, setIsLoading] = useState(true);
    const socketRef = useRef<Socket | null>(null);

    // Helper to format events display (e.g. 1.2k)
    const formatValue = (val: number) => {
        return val > 1000 ? (val / 1000).toFixed(1) + 'k' : val.toString();
    };

    useEffect(() => {
        let isMounted = true;

        async function fetchInitialMetrics() {
            try {
                const metrics = await metricsService.getDashboardMetrics();
                if (!isMounted) return;
                setEventsCount(metrics.eventsToday);
            } catch (error) {
                console.error('Failed to fetch events metric:', error);
            } finally {
                if (isMounted) setIsLoading(false);
            }
        }

        fetchInitialMetrics();

        // Establish WebSocket connection
        const rawApiUrl = getRawApiUrl();
        const baseUrl = rawApiUrl.replace(/\/api\/v1\/?$/, '');

        const socket = io(`${baseUrl}/telemetry`, {
            transports: ['websocket'],
            reconnectionAttempts: 5
        });
        socketRef.current = socket;

        socket.on('global_telemetry_event', () => {
            if (isMounted) {
                // Increment counter in real-time when new events are ingested globally
                setEventsCount(prev => prev + 1);
            }
        });

        // Keep 10s sync polling to ensure consistency with backend statistics
        const syncInterval = setInterval(async () => {
            try {
                const metrics = await metricsService.getDashboardMetrics();
                if (isMounted) {
                    setEventsCount(metrics.eventsToday);
                }
            } catch (error) {
                console.error('Failed to sync metrics:', error);
            }
        }, 10000);

        return () => {
            isMounted = false;
            clearInterval(syncInterval);
            if (socketRef.current) {
                socketRef.current.disconnect();
            }
        };
    }, []);

    return (
        <div className={styles.kpiCard}>
            <div className={styles.kpiIcon}><Activity size={20} /></div>
            <div className={styles.kpiContent}>
                <div className={styles.kpiValue}>
                    {isLoading ? '...' : formatValue(eventsCount)}
                </div>
                <div className={styles.kpiLabel}>Events Today</div>
            </div>
        </div>
    );
}
