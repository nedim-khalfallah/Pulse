'use client';

import { X } from 'lucide-react';
import { useEffect } from 'react';
import styles from './AlertModal.module.css';
import { Alert } from '@/lib/types';
import Badge from './Badge';

interface AlertModalProps {
    alert: Alert;
    isOpen: boolean;
    onClose: () => void;
}

export default function AlertModal({ alert, isOpen, onClose }: AlertModalProps) {
    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = 'unset';
        }
        return () => {
            document.body.style.overflow = 'unset';
        };
    }, [isOpen]);

    if (!isOpen) return null;

    return (
        <div className={styles.overlay} onClick={onClose}>
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                <div className={styles.header}>
                    <h2 className={styles.title}>Alert Details</h2>
                    <button className={styles.closeBtn} onClick={onClose}>
                        <X size={20} />
                    </button>
                </div>

                <div className={styles.content}>
                    <div className={styles.section}>
                        <div className={styles.row}>
                            <span className={styles.label}>Alert ID</span>
                            <span className={styles.value}>{alert.id}</span>
                        </div>
                        <div className={styles.row}>
                            <span className={styles.label}>Severity</span>
                            <Badge variant={alert.severity}>{alert.severity}</Badge>
                        </div>
                        <div className={styles.row}>
                            <span className={styles.label}>Status</span>
                            <Badge variant={alert.status}>{alert.status}</Badge>
                        </div>
                        <div className={styles.row}>
                            <span className={styles.label}>Timestamp</span>
                            <span className={styles.value}>{new Date(alert.timestamp).toLocaleString()}</span>
                        </div>
                    </div>

                    <div className={styles.section}>
                        <h3 className={styles.sectionTitle}>Detection Information</h3>
                        <div className={styles.row}>
                            <span className={styles.label}>Rule Name</span>
                            <span className={styles.value}>{alert.ruleName}</span>
                        </div>
                        <div className={styles.row}>
                            <span className={styles.label}>Description</span>
                            <span className={styles.value}>{alert.ruleDescription}</span>
                        </div>
                        <div className={styles.row}>
                            <span className={styles.label}>Event Type</span>
                            <span className={styles.value}>{alert.matchedEvent.eventType}</span>
                        </div>
                    </div>

                    <div className={styles.section}>
                        <h3 className={styles.sectionTitle}>Source Information</h3>
                        <div className={styles.row}>
                            <span className={styles.label}>Sensor ID</span>
                            <span className={styles.value}>{alert.sensorId}</span>
                        </div>
                        <div className={styles.row}>
                            <span className={styles.label}>Source IP</span>
                            <span className={styles.value}>{alert.matchedEvent.sourceIp || 'N/A'}</span>
                        </div>
                        <div className={styles.row}>
                            <span className={styles.label}>Destination IP</span>
                            <span className={styles.value}>{alert.matchedEvent.destIp || 'N/A'}</span>
                        </div>
                    </div>
                </div>

                <div className={styles.actions}>
                    <button className="btn btn-secondary" onClick={onClose}>Close</button>
                    <button className="btn btn-primary">Acknowledge</button>
                </div>
            </div>
        </div>
    );
}
