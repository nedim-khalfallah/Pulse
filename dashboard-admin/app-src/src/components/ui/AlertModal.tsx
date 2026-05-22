'use client';

import { X, Check, XCircle, ShieldAlert, Trash2, BookOpen, Terminal, Copy, AlertTriangle, Cpu, HelpCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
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
    const [activeTab, setActiveTab] = useState<'overview' | 'forensics'>('overview');
    const [copiedId, setCopiedId] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
            setActiveTab('overview'); // reset to overview tab on open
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

    const ctx = alert.context || {};
    const rawEvent = ctx.raw_event || {};
    const matchedEvent = alert.matchedEvent || {};

    const hostname = matchedEvent.hostname || rawEvent.hostname || 'Unknown Host';
    const username = matchedEvent.username || rawEvent.username || 'System/Network';
    const processName = matchedEvent.processName || rawEvent.process_name || 'System Process';
    const commandLine = matchedEvent.commandLine || rawEvent.command_line || 'N/A';

    const triggerCopy = (text: string, id: string) => {
        navigator.clipboard.writeText(text);
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 2000);
    };

    // Human-Centered Narrative Generator
    const getGeneralNarrative = () => {
        const severityWord = alert.severity.toUpperCase();
        let message = `A ${severityWord} severity security incident has been flagged on system "${hostname}". `;

        if (alert.severity === 'critical') {
            message += `VetraGuard Security AI identified high-risk indicators suggesting potential privilege exploitation or adversary tooling. Action should be taken immediately to prevent data access or system takeover.`;
        } else if (alert.severity === 'high') {
            message += `Suspicious utility activity was detected. This action matches behaviors frequently associated with target reconnaissance, defense evasion, or system credential collection.`;
        } else {
            message += `An unusual or anomalous administrative activity was logged. It may represent a legitimate operator performing diagnostic work, but requires confirmation to rule out stealth techniques.`;
        }
        return message;
    };

    // Default Remediation Checklist Generator
    const getRecommendedActions = (): string[] => {
        if (ctx.recommended_actions && Array.isArray(ctx.recommended_actions) && ctx.recommended_actions.length > 0) {
            return ctx.recommended_actions;
        }
        
        // Dynamic Fallback checklist based on alert context
        const list = [
            `Verify if this execution on host "${hostname}" was authorized by IT operations.`,
        ];

        if (processName !== 'System Process') {
            list.push(`Terminate the active process ID associated with "${processName}".`);
            list.push(`Inspect the directory path where "${processName}" executed.`);
        }

        if (username !== 'System/Network' && username !== 'NT AUTHORITY\\SYSTEM') {
            list.push(`Contact user "${username}" to confirm they ran this command.`);
            list.push(`Temporarily freeze/reset active sessions for "${username}" if compromise is suspected.`);
        }

        if (alert.severity === 'critical' || alert.severity === 'high') {
            list.push(`Isolate host "${hostname}" from the internal network to prevent lateral movement.`);
        }

        list.push(`Mark this alert as Acknowledged to notify the response team.`);
        return list;
    };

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
                {/* Header */}
                <div className={styles.header}>
                    <div className={styles.headerTitleArea}>
                        <ShieldAlert className={styles.alertIcon} size={24} />
                        <h2 className={styles.title}>Pulse Analyst Investigation</h2>
                    </div>
                    <button className={styles.closeBtn} onClick={onClose} aria-label="Close modal">
                        <X size={20} />
                    </button>
                </div>

                {/* Sub-Header Tabs */}
                <div className={styles.tabContainer}>
                    <button 
                        className={`${styles.tabBtn} ${activeTab === 'overview' ? styles.tabActive : ''}`}
                        onClick={() => setActiveTab('overview')}
                    >
                        <BookOpen size={16} />
                        Overview & Guidance
                    </button>
                    <button 
                        className={`${styles.tabBtn} ${activeTab === 'forensics' ? styles.tabActive : ''}`}
                        onClick={() => setActiveTab('forensics')}
                    >
                        <Terminal size={16} />
                        Forensics & Raw Events
                    </button>
                </div>

                {/* Body Content */}
                <div className={styles.content}>
                    <div className={styles.modalGrid}>
                        {/* LEFT COLUMN: Tab-specific Views */}
                        <div className={styles.mainCol}>
                            
                            {activeTab === 'overview' && (
                                <div className={styles.tabContentArea}>
                                    {/* Incident Summary Card */}
                                    <div className={styles.card}>
                                        <div className={styles.cardHeader}>
                                            <AlertTriangle className={styles.cardIconYellow} size={18} />
                                            <h3 className={styles.cardTitle}>What Happened?</h3>
                                        </div>
                                        <div className={styles.cardBody}>
                                            <p className={styles.narrativeBig}>
                                                {getGeneralNarrative()}
                                            </p>
                                            <div className={styles.narrativeDetailBox}>
                                                <span className={styles.narrativeMetaLabel}>Triggered Rule:</span>
                                                <span className={styles.narrativeMetaValue}>{alert.ruleName}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Intelligence Insights (ML / Decision) */}
                                    <div className={styles.card}>
                                        <div className={styles.cardHeader}>
                                            <Cpu className={styles.cardIconTeal} size={18} />
                                            <h3 className={styles.cardTitle}>Security Intelligence & ML Verdict</h3>
                                        </div>
                                        <div className={styles.cardBody}>
                                            <div className={styles.intelGrid}>
                                                <div className={styles.intelBox}>
                                                    <span className={styles.intelLabel}>Engine Classification</span>
                                                    <span className={styles.intelValue}>
                                                        {ctx.ml_class || 'System Rule Verification'}
                                                    </span>
                                                </div>
                                                <div className={styles.intelBox}>
                                                    <span className={styles.intelLabel}>Confidence Level</span>
                                                    <span className={styles.intelValue}>
                                                        {ctx.ml_confidence ? `${(parseFloat(ctx.ml_confidence) * 100).toFixed(1)}%` : 'Rule-Based Verify'}
                                                    </span>
                                                </div>
                                                <div className={styles.intelBox}>
                                                    <span className={styles.intelLabel}>Detection Source</span>
                                                    <span className={styles.intelValueCap}>
                                                        {ctx.detection_source || 'Static Signature Match'}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Guided Action Plan */}
                                    <div className={styles.card}>
                                        <div className={styles.cardHeader}>
                                            <Check className={styles.cardIconGreen} size={18} />
                                            <h3 className={styles.cardTitle}>Recommended Remediation Plan</h3>
                                        </div>
                                        <div className={styles.cardBody}>
                                            <p className={styles.guideIntro}>
                                                Follow these concrete action steps to contain and audit this threat:
                                            </p>
                                            <div className={styles.remediationChecklist}>
                                                {getRecommendedActions().map((action, index) => (
                                                    <label key={index} className={styles.checklistLabel}>
                                                        <input type="checkbox" className={styles.checkboxInput} />
                                                        <span className={styles.checklistText}>{action}</span>
                                                    </label>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {activeTab === 'forensics' && (
                                <div className={styles.tabContentArea}>
                                    {/* Execution Context & CLI */}
                                    <div className={styles.card}>
                                        <div className={styles.cardHeader}>
                                            <Terminal className={styles.cardIconTeal} size={18} />
                                            <h3 className={styles.cardTitle}>Process Execution Details</h3>
                                        </div>
                                        <div className={styles.cardBody}>
                                            <div className={styles.processMetaGrid}>
                                                <div className={styles.processField}>
                                                    <span className={styles.processLabel}>Target Process</span>
                                                    <span className={styles.processValue}><code>{processName}</code></span>
                                                </div>
                                                <div className={styles.processField}>
                                                    <span className={styles.processLabel}>Trigger User</span>
                                                    <span className={styles.processValue}><code>{username}</code></span>
                                                </div>
                                                <div className={styles.processField}>
                                                    <span className={styles.processLabel}>Binary Execution Path</span>
                                                    <span className={styles.processValue}><code>{matchedEvent.processPath || rawEvent.process_path || 'N/A'}</code></span>
                                                </div>
                                            </div>

                                            <div className={styles.consoleBlockTitleArea}>
                                                <span className={styles.consoleTitle}>Command Line Arguments</span>
                                                <button 
                                                    className={styles.copyBtn} 
                                                    onClick={() => triggerCopy(commandLine, 'cli')}
                                                >
                                                    <Copy size={13} />
                                                    {copiedId === 'cli' ? 'Copied!' : 'Copy CMD'}
                                                </button>
                                            </div>
                                            <pre className={styles.consoleBlock}>
                                                <code>{commandLine}</code>
                                            </pre>
                                        </div>
                                    </div>

                                    {/* Original Rule Details */}
                                    <div className={styles.card}>
                                        <div className={styles.cardHeader}>
                                            <HelpCircle className={styles.cardIconTeal} size={18} />
                                            <h3 className={styles.cardTitle}>Detection Logic Description</h3>
                                        </div>
                                        <div className={styles.cardBody}>
                                            <div className={styles.analystReportCard}>
                                                {renderMarkdown(alert.ruleDescription)}
                                            </div>
                                        </div>
                                    </div>

                                    {/* MITRE ATT&CK Alignment */}
                                    {ctx.mitre_attack && (ctx.mitre_attack.tactic || ctx.mitre_attack.technique_id) && (
                                        <div className={styles.card}>
                                            <div className={styles.cardHeader}>
                                                <ShieldAlert className={styles.cardIconTeal} size={18} />
                                                <h3 className={styles.cardTitle}>MITRE ATT&CK Mapping</h3>
                                            </div>
                                            <div className={styles.cardBody}>
                                                <div className={styles.mitreGrid}>
                                                    {ctx.mitre_attack.tactic && (
                                                        <div className={styles.mitreBadgeItem}>
                                                            <span className={styles.mitreLabel}>Tactic</span>
                                                            <span className={styles.mitreBadge}>{ctx.mitre_attack.tactic}</span>
                                                        </div>
                                                    )}
                                                    {ctx.mitre_attack.technique_id && (
                                                        <div className={styles.mitreBadgeItem}>
                                                            <span className={styles.mitreLabel}>Technique ID</span>
                                                            <span className={styles.mitreBadgeRed}>{ctx.mitre_attack.technique_id}</span>
                                                        </div>
                                                    )}
                                                    {ctx.mitre_attack.technique && (
                                                        <div className={styles.mitreBadgeItem}>
                                                            <span className={styles.mitreLabel}>Technique Name</span>
                                                            <span className={styles.mitreBadgeText}>{ctx.mitre_attack.technique}</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {/* Raw JSON telemetry payload */}
                                    <div className={styles.card}>
                                        <div className={styles.cardHeader}>
                                            <Cpu className={styles.cardIconTeal} size={18} />
                                            <h3 className={styles.cardTitle}>Raw Telemetry Event</h3>
                                            <button 
                                                className={styles.copyJsonBtn} 
                                                onClick={() => triggerCopy(JSON.stringify(rawEvent, null, 2), 'json')}
                                            >
                                                <Copy size={13} />
                                                {copiedId === 'json' ? 'Copied JSON!' : 'Copy JSON'}
                                            </button>
                                        </div>
                                        <div className={styles.cardBody}>
                                            <pre className={styles.jsonConsoleBlock}>
                                                <code>{JSON.stringify(rawEvent, null, 2)}</code>
                                            </pre>
                                        </div>
                                    </div>
                                </div>
                            )}

                        </div>

                        {/* RIGHT COLUMN: Incident Metadata Panel (Persistent Sidebar) */}
                        <div className={styles.sidebarCol}>
                            {/* Incident Status */}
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

                            {/* Telemetry Origin */}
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
                                        <span className={styles.metaValue}><code>{matchedEvent.sourceIp || 'N/A'}</code></span>
                                    </div>
                                    <div className={styles.metaRow}>
                                        <span className={styles.metaLabel}>Destination IP</span>
                                        <span className={styles.metaValue}><code>{matchedEvent.destIp || 'N/A'}</code></span>
                                    </div>
                                </div>
                            </div>

                            {/* GeoIP Geographic Origin */}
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

                            {/* Threat Intelligence Indicator */}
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

                            {/* Audit Logging History */}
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

                {/* Footer buttons */}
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
