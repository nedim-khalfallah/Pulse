'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Trash2, Download } from 'lucide-react';
import styles from './TerminalView.module.css';

export interface LogEntry {
    id: string;
    timestamp: string;
    level: 'info' | 'warn' | 'error' | 'success' | 'debug';
    message: string;
    source?: string;
}

interface TerminalViewProps {
    logs: LogEntry[];
    className?: string;
    streamActive?: boolean;
}

export default function TerminalView({ logs, className, streamActive = true }: TerminalViewProps) {
    const bottomRef = useRef<HTMLDivElement>(null);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const [isPaused, setIsPaused] = useState(!streamActive);
    const [displayLogs, setDisplayLogs] = useState<LogEntry[]>([]);
    const [userScrolledUp, setUserScrolledUp] = useState(false);

    useEffect(() => {
        // Initialize
        setDisplayLogs(logs);
    }, []);

    useEffect(() => {
        if (!isPaused && logs.length > 0) {
            setDisplayLogs(logs);
        }
    }, [logs, isPaused]);

    useEffect(() => {
        // Only scroll to bottom if the user hasn't scrolled up
        if (!isPaused && !userScrolledUp) {
            bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
        }
    }, [displayLogs, isPaused, userScrolledUp]);

    const handleScroll = () => {
        if (!scrollContainerRef.current) return;
        const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;

        // If user is close to bottom (within 50px), assume they want to stick to bottom
        const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
        setUserScrolledUp(!isAtBottom);
    };

    const handleClear = () => {
        setDisplayLogs([]);
    };

    const togglePause = () => {
        setIsPaused(!isPaused);
    };

    return (
        <div className={`${styles.terminalContainer} ${className}`}>
            <div className={styles.header}>
                <div className={`${styles.status} ${isPaused ? styles.paused : ''}`}>
                    <div className={styles.statusDot}></div>
                    <span>{isPaused ? 'STREAM PAUSED' : 'LIVE STREAM'}</span>
                </div>
                <div className={styles.controls}>
                    <button
                        className={`${styles.controlBtn} ${isPaused ? styles.active : ''}`}
                        onClick={togglePause}
                        title={isPaused ? "Resume Stream" : "Pause Stream"}
                    >
                        {isPaused ? <Play size={12} /> : <Pause size={12} />}
                    </button>
                    <button
                        className={styles.controlBtn}
                        onClick={handleClear}
                        title="Clear view"
                    >
                        <Trash2 size={12} />
                    </button>
                    {/* Placeholder for download/copy */}
                </div>
            </div>

            <div
                className={styles.logs}
                ref={scrollContainerRef}
                onScroll={handleScroll}
            >
                {displayLogs.map((log) => (
                    <div key={log.id} className={styles.logEntry}>
                        <span className={styles.timestamp}>
                            {new Date(log.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 })}
                        </span>
                        <span className={`${styles.level} ${styles[log.level]}`}>
                            [{log.level.toUpperCase()}]
                        </span>
                        <span className={styles.message}>
                            {log.source && <span style={{ opacity: 0.6 }}>{log.source}: </span>}
                            {log.message}
                        </span>
                    </div>
                ))}
                {displayLogs.length === 0 && (
                    <div style={{ color: '#444', textAlign: 'center', marginTop: '2rem' }}>
                        // Console cleared. Waiting for new data...
                    </div>
                )}
                <div ref={bottomRef} />
            </div>
        </div>
    );
}
