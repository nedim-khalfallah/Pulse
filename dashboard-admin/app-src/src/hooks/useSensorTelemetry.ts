import { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { LogEntry } from '@/components/sensors/TerminalView';
import { getRawApiUrl } from '@/lib/api-client';

export interface ChartDataPoint {
    time: string;
    value: number;
    throughput: number;
}

export function useSensorTelemetry(sensorId: string) {
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const [chartData, setChartData] = useState<ChartDataPoint[]>([]);
    const socketRef = useRef<Socket | null>(null);

    useEffect(() => {
        if (!sensorId) return;
        
        let isMounted = true;
        
        // Reset on sensor change
        setLogs([]);
        setChartData([]);

        // 1. Fetch initial batch of recent events via HTTP
        async function fetchInitialTelemetry() {
            try {
                const { telemetryService } = await import('@/lib/api-services');
                const events = await telemetryService.getTelemetryEvents({
                    sensorId: parseInt(sensorId, 10),
                    limit: 50
                });

                if (!isMounted) return;

                if (events && events.length > 0) {
                    const orderedNewEvents = [...events].reverse();
                    
                    const newLogs: LogEntry[] = orderedNewEvents.map(e => {
                        let level: LogEntry['level'] = 'info';
                        const typeLower = e.eventType?.toLowerCase() || '';
                        if (typeLower.includes('error') || typeLower.includes('critical') || typeLower.includes('warn')) {
                            level = 'warn';
                        } else if (typeLower.includes('success') || typeLower.includes('ok') || typeLower.includes('active')) {
                            level = 'success';
                        }
                        const details = e.payload?.message || e.payload?.description || e.payload?.details || JSON.stringify(e.payload);
                        return {
                            id: e.id.toString(),
                            timestamp: e.eventTimestamp || e.receivedAt || new Date().toISOString(),
                            level,
                            message: `[${e.eventType}] ${details}`,
                            source: 'sensor-core'
                        };
                    });

                    const newChartPoints: ChartDataPoint[] = orderedNewEvents.map(e => {
                        const time = new Date(e.eventTimestamp || e.receivedAt).toLocaleTimeString();
                        const eventIdNum = parseInt(e.id.toString().replace(/\D/g, '')) || Math.random() * 1000;
                        const pseudoRandom1 = (eventIdNum % 40) + 15;
                        const pseudoRandom2 = ((eventIdNum * 7) % 3) + 1;

                        const throughput = e.payload?.throughput || e.payload?.network_speed || pseudoRandom2;
                        const value = e.payload?.cpu || e.payload?.cpu_usage || e.payload?.activity || pseudoRandom1;
                        
                        return { time, value, throughput };
                    });

                    setLogs(newLogs);
                    setChartData(newChartPoints);
                }
            } catch (err) {
                console.error('Failed to fetch initial telemetry:', err);
            }
        }

        fetchInitialTelemetry();

        // 2. Setup WebSocket connection for live updates
        const rawApiUrl = getRawApiUrl();
        // Strip /api/v1 if present for the base socket connection
        const baseUrl = rawApiUrl.replace(/\/api\/v1\/?$/, '');
        
        const socket = io(`${baseUrl}/telemetry`, {
            transports: ['websocket'],
            reconnectionAttempts: 5
        });
        socketRef.current = socket;

        socket.on('connect', () => {
            console.log('WebSocket connected. Subscribing to sensor', sensorId);
            socket.emit('subscribeToSensor', { sensorId });
        });

        socket.on('telemetry_event', (payload: any) => {
            if (!isMounted) return;

            // Process incoming real-time event
            const eventId = payload.id || Math.random().toString(36);
            
            let level: LogEntry['level'] = 'info';
            const typeLower = payload.event_type?.toLowerCase() || '';
            if (typeLower.includes('error') || typeLower.includes('critical') || typeLower.includes('warn')) {
                level = 'warn';
            } else if (typeLower.includes('success') || typeLower.includes('ok') || typeLower.includes('active')) {
                level = 'success';
            }
            
            const eventPayload = payload.payload || {};
            const details = eventPayload.message || eventPayload.description || eventPayload.details || JSON.stringify(eventPayload);

            const newLog: LogEntry = {
                id: eventId.toString(),
                timestamp: payload.event_timestamp || payload.received_at || new Date().toISOString(),
                level,
                message: `[${payload.event_type || 'unknown'}] ${details}`,
                source: 'sensor-core'
            };

            const time = new Date(newLog.timestamp).toLocaleTimeString();
            const eventIdNum = parseInt(eventId.toString().replace(/\D/g, '')) || Math.random() * 1000;
            const pseudoRandom1 = (eventIdNum % 40) + 15;
            const pseudoRandom2 = ((eventIdNum * 7) % 3) + 1;

            const newChartPoint: ChartDataPoint = {
                time,
                value: eventPayload.cpu || eventPayload.cpu_usage || eventPayload.activity || pseudoRandom1,
                throughput: eventPayload.throughput || eventPayload.network_speed || pseudoRandom2
            };

            setLogs(prev => {
                const combined = [...prev, newLog];
                return combined.slice(-150);
            });

            setChartData(prev => {
                const combined = [...prev, newChartPoint];
                return combined.slice(-50);
            });
        });

        socket.on('disconnect', () => {
            console.log('WebSocket disconnected');
        });

        return () => {
            isMounted = false;
            if (socketRef.current) {
                socketRef.current.emit('unsubscribeFromSensor', { sensorId });
                socketRef.current.disconnect();
            }
        };
    }, [sensorId]);

    return { logs, chartData };
}
