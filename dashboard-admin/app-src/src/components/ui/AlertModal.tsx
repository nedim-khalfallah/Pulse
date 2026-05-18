'use client';

import { X, Check, XCircle, ShieldAlert, Trash2 } from 'lucide-react';
import { useEffect } from 'react';
import styles from './AlertModal.module.css';
import { Alert } from '@/lib/types';
import Badge from './Badge';
import GeoIpBadge from './GeoIpBadge';

interface AlertModalProps {
    alert: Alert;
    isOpen: boolean;
    onClose: () => void;
    onAcknowledge?: (alert: Alert) => Promise<void>;
    onDismiss?: (alert: Alert) => Promise<void>;
    onDelete?: (alert: Alert) => void;
    actionLoading?: string | null;
}

export default function AlertModal({ alert, isOpen, onClose, onAcknowledge, onDismiss, onDelete, actionLoading }: AlertModalProps) {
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

    if (!isOpen || !alert) return null;

    const isActioning = actionLoading === alert.id;
    const isAcknowledged = alert.status === 'acknowledged';
    const isDismissed = alert.status === 'dismissed' || alert.status === 'false_positive' as string;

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
                            <span className={styles.value}>{alert.matchedEvent?.eventType}</span>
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
                            <span className={styles.value}>{alert.matchedEvent?.sourceIp || 'N/A'}</span>
                        </div>
                        <div className={styles.row}>
                            <span className={styles.label}>Destination IP</span>
                            <span className={styles.value}>{alert.matchedEvent?.destIp || 'N/A'}</span>
                        </div>
                        {alert.matchedEvent?.destPort && (
                            <div className={styles.row}>
                                <span className={styles.label}>Destination Port</span>
                                <span className={styles.value}>{alert.matchedEvent.destPort}</span>
                            </div>
                        )}
                        {alert.matchedEvent?.protocol && (
                            <div className={styles.row}>
                                <span className={styles.label}>Protocol</span>
                                <span className={styles.value}>{alert.matchedEvent.protocol}</span>
                            </div>
                        )}
                        {/* Geo-IP enrichment */}
                        {(alert.sourceCountryCode || alert.sourceAsn) && (
                            <div className={styles.row}>
                                <span className={styles.label}>Origin</span>
                                <GeoIpBadge
                                    countryCode={alert.sourceCountryCode}
                                    country={alert.sourceCountry}
                                    asn={alert.sourceAsn}
                                    asnOrg={alert.sourceAsnOrg}
                                />
                            </div>
                        )}
                        {/* Threat intel IOC indicator */}
                        {alert.isKnownIoc && (
                            <div className={styles.row}>
                                <span className={styles.label}>Threat Intel</span>
                                <span className={styles.iocBadge}>
                                    <ShieldAlert size={13} />
                                    Known IOC
                                    {alert.iocType && <span className={styles.iocType}> · {alert.iocType}</span>}
                                    {alert.iocSource && <span className={styles.iocSource}> via {alert.iocSource}</span>}
                                </span>
                            </div>
                        )}
                    </div>

                    {(alert.acknowledgedBy || alert.acknowledgedAt) && (
                        <div className={styles.section}>
                            <h3 className={styles.sectionTitle}>Acknowledgement</h3>
                            {alert.acknowledgedBy && (
                                <div className={styles.row}>
                                    <span className={styles.label}>Acknowledged By</span>
                                    <span className={styles.value}>{alert.acknowledgedBy}</span>
                                </div>
                            )}
                            {alert.acknowledgedAt && (
                                <div className={styles.row}>
                                    <span className={styles.label}>Acknowledged At</span>
                                    <span className={styles.value}>{new Date(alert.acknowledgedAt).toLocaleString()}</span>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className={styles.actions}>
                    {onDelete && (
                        <button
                            className="btn btn-danger"
                            onClick={() => onDelete(alert)}
                            style={{ marginRight: 'auto', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                            disabled={isActioning}
                        >
                            <Trash2 size={15} />
                            Delete
                        </button>
                    )}
                    <button className="btn btn-secondary" onClick={onClose}>Close</button>
                    {onAcknowledge && (
                        <button
                            className={`btn ${isAcknowledged ? 'btn-success' : 'btn-primary'}`}
                            onClick={() => onAcknowledge(alert)}
                            disabled={isActioning || isAcknowledged}
                        >
                            <Check size={15} />
                            {isAcknowledged ? 'Acknowledged' : isActioning ? 'Processing...' : 'Acknowledge'}
                        </button>
                    )}
                    {onDismiss && (
                        <button
                            className={`btn ${isDismissed ? 'btn-muted' : 'btn-danger'}`}
                            onClick={() => onDismiss(alert)}
                            disabled={isActioning || isDismissed}
                        >
                            <XCircle size={15} />
                            {isDismissed ? 'Dismissed' : isActioning ? 'Processing...' : 'Dismiss'}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
