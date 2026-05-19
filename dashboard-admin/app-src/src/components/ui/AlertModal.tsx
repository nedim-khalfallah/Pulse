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

    const renderMarkdown = (text: string) => {
        if (!text) return null;
        
        const lines = text.split('\n');
        let inCodeBlock = false;
        let codeContent: string[] = [];
        const elements: React.ReactNode[] = [];
        
        const parseBoldAndCode = (str: string) => {
            const parts: React.ReactNode[] = [];
            let index = 0;
            const regex = /(\*\*.*?\*\*|`.*?`)/g;
            let match;
            
            while ((match = regex.exec(str)) !== null) {
                const matchIndex = match.index;
                const matchText = match[0];
                
                if (matchIndex > index) {
                    parts.push(str.substring(index, matchIndex));
                }
                
                if (matchText.startsWith('**') && matchText.endsWith('**')) {
                    parts.push(<strong key={matchIndex}>{matchText.slice(2, -2)}</strong>);
                } else if (matchText.startsWith('`') && matchText.endsWith('`')) {
                    parts.push(<code key={matchIndex} className={styles.inlineCode}>{matchText.slice(1, -1)}</code>);
                }
                
                index = regex.lastIndex;
            }
            
            if (index < str.length) {
                parts.push(str.substring(index));
            }
            
            return parts.length > 0 ? parts : str;
        };
        
        lines.forEach((line, lineIdx) => {
            const trimmed = line.trim();
            
            if (trimmed.startsWith('```')) {
                if (inCodeBlock) {
                    inCodeBlock = false;
                    elements.push(
                        <pre key={`code-${lineIdx}`} className={styles.codeBlock}>
                            <code>{codeContent.join('\n')}</code>
                        </pre>
                    );
                    codeContent = [];
                } else {
                    inCodeBlock = true;
                }
                return;
            }
            
            if (inCodeBlock) {
                codeContent.push(line);
                return;
            }
            
            if (trimmed === '---') {
                elements.push(<hr key={lineIdx} className={styles.divider} />);
                return;
            }
            
            if (trimmed.startsWith('### ')) {
                elements.push(<h3 key={lineIdx} className={styles.mdH3}>{parseBoldAndCode(trimmed.slice(4))}</h3>);
                return;
            }
            if (trimmed.startsWith('#### ')) {
                elements.push(<h4 key={lineIdx} className={styles.mdH4}>{parseBoldAndCode(trimmed.slice(5))}</h4>);
                return;
            }
            
            if (trimmed.startsWith('* ')) {
                elements.push(
                    <li key={lineIdx} className={styles.mdLi}>
                        {parseBoldAndCode(trimmed.slice(2))}
                    </li>
                );
                return;
            }
            
            const numMatch = trimmed.match(/^(\d+)\.\s(.*)/);
            if (numMatch) {
                elements.push(
                    <div key={lineIdx} className={styles.mdNumberedLi}>
                        <span className={styles.mdListNumber}>{numMatch[1]}.</span>
                        <span className={styles.mdListText}>{parseBoldAndCode(numMatch[2])}</span>
                    </div>
                );
                return;
            }
            
            if (trimmed.length > 0) {
                elements.push(<p key={lineIdx} className={styles.mdP}>{parseBoldAndCode(line)}</p>);
            }
        });
        
        return <div className={styles.markdownContainer}>{elements}</div>;
    };

    return (
        <div className={styles.overlay} onClick={onClose}>
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                <div className={styles.header}>
                    <h2 className={styles.title}>Pulse Analyst Investigation</h2>
                    <button className={styles.closeBtn} onClick={onClose}>
                        <X size={20} />
                    </button>
                </div>

                <div className={styles.content}>
                    <div className={styles.modalGrid}>
                        {/* LEFT COLUMN: Rich Incident Analysis */}
                        <div className={styles.mainCol}>
                            <div className={styles.alertHeaderSummary}>
                                <div className={styles.ruleTitleRow}>
                                    <ShieldAlert className={styles.alertIcon} size={28} />
                                    <div>
                                        <h3 className={styles.ruleNameText}>{alert.ruleName}</h3>
                                        <p className={styles.eventTypeText}>
                                            Sensor Event Category: <code>{alert.matchedEvent?.eventType || 'System Event'}</code>
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className={styles.analystReportCard}>
                                {renderMarkdown(alert.ruleDescription)}
                            </div>
                        </div>

                        {/* RIGHT COLUMN: Sidebar Metadata Panel */}
                        <div className={styles.sidebarCol}>
                            {/* Workflow status */}
                            <div className={styles.metaSection}>
                                <h4 className={styles.sidebarSectionTitle}>Incident Status</h4>
                                <div className={styles.metaGrid}>
                                    <div className={styles.metaBox}>
                                        <span className={styles.metaLabel}>Severity</span>
                                        <Badge variant={alert.severity}>{alert.severity}</Badge>
                                    </div>
                                    <div className={styles.metaBox}>
                                        <span className={styles.metaLabel}>Workflow</span>
                                        <Badge variant={alert.status}>{alert.status}</Badge>
                                    </div>
                                </div>
                            </div>

                            {/* Telemetry info */}
                            <div className={styles.metaSection}>
                                <h4 className={styles.sidebarSectionTitle}>Origin & Telemetry</h4>
                                <div className={styles.metaList}>
                                    <div className={styles.metaRow}>
                                        <span className={styles.metaLabel}>Alert ID</span>
                                        <span className={styles.metaValue}>#{alert.id}</span>
                                    </div>
                                    <div className={styles.metaRow}>
                                        <span className={styles.metaLabel}>Sensor ID</span>
                                        <span className={styles.metaValue}>Sensor {alert.sensorId}</span>
                                    </div>
                                    <div className={styles.metaRow}>
                                        <span className={styles.metaLabel}>Source IP</span>
                                        <span className={styles.metaValue}><code>{alert.matchedEvent?.sourceIp || 'N/A'}</code></span>
                                    </div>
                                    <div className={styles.metaRow}>
                                        <span className={styles.metaLabel}>Destination IP</span>
                                        <span className={styles.metaValue}><code>{alert.matchedEvent?.destIp || 'N/A'}</code></span>
                                    </div>
                                </div>
                            </div>

                            {/* GeoIP origin */}
                            {(alert.sourceCountryCode || alert.sourceAsn) && (
                                <div className={styles.metaSection}>
                                    <h4 className={styles.sidebarSectionTitle}>Geographic Origin</h4>
                                    <div className={styles.metaList}>
                                        <div className={styles.metaRow}>
                                            <span className={styles.metaLabel}>Origin Country</span>
                                            <GeoIpBadge
                                                countryCode={alert.sourceCountryCode}
                                                country={alert.sourceCountry}
                                                asn={alert.sourceAsn}
                                                asnOrg={alert.sourceAsnOrg}
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Threat Intelligence */}
                            {alert.isKnownIoc && (
                                <div className={styles.metaSection}>
                                    <h4 className={styles.sidebarSectionTitle}>Threat Intelligence</h4>
                                    <div className={styles.iocSection}>
                                        <div className={styles.iocBadge}>
                                            <ShieldAlert size={14} />
                                            <span>Known Malicious IOC</span>
                                        </div>
                                        {alert.iocType && <p className={styles.iocDetailText}>Type: <strong>{alert.iocType}</strong></p>}
                                        {alert.iocSource && <p className={styles.iocDetailText}>Source: <em>{alert.iocSource}</em></p>}
                                    </div>
                                </div>
                            )}

                            {/* Incident Audit History */}
                            <div className={styles.metaSection}>
                                <h4 className={styles.sidebarSectionTitle}>Audit History</h4>
                                <div className={styles.metaList}>
                                    <div className={styles.metaRow}>
                                        <span className={styles.metaLabel}>Detected</span>
                                        <span className={styles.metaValue}>{new Date(alert.timestamp).toLocaleString()}</span>
                                    </div>
                                    {alert.acknowledgedBy && (
                                        <div className={styles.metaRow}>
                                            <span className={styles.metaLabel}>ACK by</span>
                                            <span className={styles.metaValue}>{alert.acknowledgedBy}</span>
                                        </div>
                                    )}
                                    {alert.acknowledgedAt && (
                                        <div className={styles.metaRow}>
                                            <span className={styles.metaLabel}>ACK at</span>
                                            <span className={styles.metaValue}>{new Date(alert.acknowledgedAt).toLocaleString()}</span>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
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
