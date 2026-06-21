'use client';

import { X, Check, XCircle, ShieldAlert, Shield, Trash2, BookOpen, Terminal, Copy, AlertTriangle, Cpu, HelpCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import styles from './AlertModal.module.css';
import { Alert, Sensor } from '@/lib/types';
import Badge from './Badge';
import GeoIpBadge from './GeoIpBadge';
import { sensorsService, alertsService } from '@/lib/api-services';
import ExclusionDraftModal from './ExclusionDraftModal';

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
    const [sensorData, setSensorData] = useState<Sensor | null>(null);
    const [showExclusionModal, setShowExclusionModal] = useState(false);

    // ML Analyst Feedback state
    const [feedbackLabel, setFeedbackLabel] = useState<'true_positive' | 'false_positive' | 'uncertain' | null>(null);
    const [feedbackNotes, setFeedbackNotes] = useState('');
    const [isFeedbackSubmitting, setIsFeedbackSubmitting] = useState(false);
    const [feedbackResult, setFeedbackResult] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const handleFeedbackSubmit = async () => {
        if (!feedbackLabel) return;
        setIsFeedbackSubmitting(true);
        setFeedbackResult(null);
        try {
            await alertsService.submitMlFeedback(alert.id, feedbackLabel, feedbackNotes);
            setFeedbackResult({
                type: 'success',
                message: 'Verdict submitted successfully! The model will be retrained using this data.'
            });
            setTimeout(() => {
                onClose();
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new Event('refresh_alerts'));
                }
                // Reset form state
                setFeedbackLabel(null);
                setFeedbackNotes('');
                setFeedbackResult(null);
            }, 2000);
        } catch (err: any) {
            console.error('Failed to submit feedback:', err);
            setFeedbackResult({
                type: 'error',
                message: err.message || 'Failed to submit analyst feedback. Please try again.'
            });
            setIsFeedbackSubmitting(false);
        }
    };
    const [edrStatus, setEdrStatus] = useState<{
        isolate?: 'pending' | 'success' | 'failed';
        quarantine?: 'pending' | 'success' | 'failed';
    }>({});
    const [edrMessage, setEdrMessage] = useState<string | null>(null);

    const getConfidenceScore = (a: any) => {
        if (!a) return 0;
        if (a.context?.confidence !== undefined) {
            return parseFloat(a.context.confidence);
        }
        if (a.context?.ml_confidence !== undefined) {
            return parseFloat(a.context.ml_confidence) * 100;
        }
        if (a.severity === 'critical') return 95;
        if (a.severity === 'high') return 85;
        if (a.severity === 'medium') return 65;
        return 40;
    };

    const confidence = getConfidenceScore(alert);
    const isMediumConfidence = alert && confidence >= 50 && confidence <= 91;

    const handleIsolateHost = async () => {
        if (!alert?.sensorId) return;
        setEdrStatus(prev => ({ ...prev, isolate: 'pending' }));
        setEdrMessage(null);
        try {
            await sensorsService.controlAgent(alert.sensorId, 'isolate', { enabled: true });
            setEdrStatus(prev => ({ ...prev, isolate: 'success' }));
            setEdrMessage('Host isolation command successfully sent to agent.');
        } catch (err: any) {
            console.error('Failed to isolate host:', err);
            setEdrStatus(prev => ({ ...prev, isolate: 'failed' }));
            setEdrMessage(err.message || 'Failed to dispatch isolation command.');
        }
    };

    const handleQuarantineFile = async () => {
        if (!alert?.sensorId) return;
        const filePath = alert?.matchedEvent?.filePath || alert?.matchedEvent?.processPath || '';
        if (!filePath) return;
        setEdrStatus(prev => ({ ...prev, quarantine: 'pending' }));
        setEdrMessage(null);
        try {
            await sensorsService.controlAgent(alert.sensorId, 'quarantine', { filePath });
            setEdrStatus(prev => ({ ...prev, quarantine: 'success' }));
            setEdrMessage(`Quarantine request sent for: ${filePath}`);
        } catch (err: any) {
            console.error('Failed to quarantine file:', err);
            setEdrStatus(prev => ({ ...prev, quarantine: 'failed' }));
            setEdrMessage(err.message || 'Failed to dispatch quarantine command.');
        }
    };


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

    useEffect(() => {
        if (!isOpen || !alert?.sensorId) {
            setSensorData(null);
            return;
        }

        let isMounted = true;
        async function fetchSensor() {
            try {
                const data = await sensorsService.getSensorById(alert.sensorId);
                if (isMounted) {
                    setSensorData(data);
                }
            } catch (err) {
                console.error('Failed to fetch sensor details:', err);
            }
        }
        fetchSensor();

        return () => {
            isMounted = false;
        };
    }, [alert?.sensorId, isOpen]);

    if (!isOpen || !alert) return null;

    const isActioning = actionLoading === alert.id;
    const isAcknowledged = alert.status === 'acknowledged';
    const isDismissed = alert.status === 'dismissed' || alert.status === 'false_positive' as string;

    const ctx = alert.context || {};
    const rawEvent = ctx.raw_event || {};
    const matchedEvent = alert.matchedEvent || {};

    const hostname = (typeof matchedEvent.hostname === 'string' ? matchedEvent.hostname : null) || (typeof rawEvent.hostname === 'string' ? rawEvent.hostname : null) || sensorData?.hostname || 'Unknown Host';
    const rawOs = (typeof rawEvent.os === 'string' ? rawEvent.os : null) || (typeof sensorData?.os === 'string' ? sensorData.os : null) || 'Linux';
    const displayOs = (rawOs && typeof rawOs === 'string' && rawOs.length > 0) ? (rawOs.charAt(0).toUpperCase() + rawOs.slice(1)) : 'Linux';
    const username = (typeof matchedEvent.username === 'string' ? matchedEvent.username : null) || (typeof rawEvent.username === 'string' ? rawEvent.username : null) || 'System/Network';
    const processName = (typeof matchedEvent.processName === 'string' ? matchedEvent.processName : null) || (typeof rawEvent.process_name === 'string' ? rawEvent.process_name : null) || 'System Process';
    const commandLine = (typeof matchedEvent.commandLine === 'string' ? matchedEvent.commandLine : null) || (typeof rawEvent.command_line === 'string' ? rawEvent.command_line : null) || 'N/A';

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
            message += `Pulse Security AI identified high-risk indicators suggesting potential privilege exploitation or adversary tooling. Action should be taken immediately to prevent data access or system takeover.`;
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

                {/* Horizontal Summary Strip */}
                <div className={styles.metadataStrip}>
                    <div className={styles.stripCol}>
                        <span className={styles.stripLabel}>Target Host</span>
                        <div className={styles.stripMainValue}>{hostname}</div>
                        <span className={styles.stripSubValue}>Sensor {alert.sensorId} • OS: {displayOs}</span>
                    </div>
                    <div className={styles.stripCol}>
                        <span className={styles.stripLabel}>Network Connection</span>
                        <div className={styles.stripMainValue}>
                            {matchedEvent.sourceIp || 'Host Event'}
                            {matchedEvent.destIp && <span className={styles.stripArrow}> → </span>}
                            {matchedEvent.destIp || ''}
                        </div>
                        <span className={styles.stripSubValue}>
                            {matchedEvent.protocol || 'Local process telemetry'} {matchedEvent.destPort ? `(Port ${matchedEvent.destPort})` : ''}
                        </span>
                    </div>
                    <div className={styles.stripCol}>
                        <span className={styles.stripLabel}>Severity & Workflow</span>
                        <div className={styles.stripBadgesRow}>
                            <Badge variant={alert.severity}>{alert.severity}</Badge>
                            <Badge variant={alert.status}>{alert.status}</Badge>
                        </div>
                        <span className={styles.stripSubValue}>Alert ID: #{alert.id}</span>
                    </div>
                    <div className={styles.stripCol}>
                        <span className={styles.stripLabel}>Threat Context</span>
                        <div className={styles.stripIntelRow}>
                            {alert.isKnownIoc ? (
                                <span className={styles.iocAlertBadge}>🚨 Known Malicious IOC</span>
                            ) : (
                                <span className={styles.iocSafeBadge}>🛡️ Verified Signature</span>
                            )}
                            {alert.sourceCountryCode && (
                                <GeoIpBadge
                                    countryCode={alert.sourceCountryCode}
                                    country={alert.sourceCountry}
                                    asn={alert.sourceAsn}
                                    asnOrg={alert.sourceAsnOrg}
                                />
                            )}
                        </div>
                        <span className={styles.stripSubValue}>
                            Detected: {new Date(alert.timestamp).toLocaleString()}
                        </span>
                    </div>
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
                    {ctx.exclusion_shadow_candidate && (
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '12px',
                                fontSize: '0.82rem',
                                color: '#f59e0b',
                                backgroundColor: '#201608',
                                border: '1px solid #d97706',
                                borderRadius: '8px',
                                padding: '12px 16px',
                                marginBottom: '16px',
                                width: '100%',
                                boxSizing: 'border-box'
                            }}
                        >
                            <span style={{ fontSize: '1.25rem' }}>⚠️</span>
                            <div>
                                This alert matches a shadow exclusion rule: <strong>{ctx.exclusion_shadow_candidate.name}</strong>.
                                {ctx.exclusion_shadow_candidate.expires && (
                                    <span> It will be suppressed from <strong>{new Date(ctx.exclusion_shadow_candidate.expires).toLocaleString()}</strong>.</span>
                                )}
                            </div>
                        </div>
                    )}
                    <div className={styles.fullWidthLayout}>
                        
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

                                {/* Guarded Manual Action / EDR Action Panel */}
                                {isMediumConfidence && (
                                    <div className={`${styles.card} ${styles.edrCard}`}>
                                        <div className={styles.cardHeader}>
                                            <Shield className={styles.cardIconTeal} size={18} />
                                            <h3 className={styles.cardTitle}>Guarded Manual Action Required</h3>
                                            <span className={styles.confidenceBadge}>{confidence.toFixed(0)}% Confidence Threat</span>
                                        </div>
                                        <div className={styles.cardBody}>
                                            <p className={styles.edrIntro}>
                                                Pulse has routed this incident to manual approval because the threat confidence is in the guarded band ({confidence.toFixed(0)}%). 
                                                You can execute immediate out-of-band containment actions:
                                            </p>
                                            
                                            <div className={styles.edrActionsGrid}>
                                                <button
                                                    className={`${styles.edrBtn} ${styles.isolateBtn} ${edrStatus.isolate === 'pending' ? styles.loading : ''}`}
                                                    onClick={handleIsolateHost}
                                                    disabled={edrStatus.isolate === 'pending' || edrStatus.isolate === 'success'}
                                                >
                                                    <ShieldAlert size={16} />
                                                    {edrStatus.isolate === 'pending' ? 'Isolating Host...' : edrStatus.isolate === 'success' ? 'Host Isolated ✓' : 'Isolate Host'}
                                                </button>

                                                <button
                                                    className={`${styles.edrBtn} ${styles.quarantineBtn} ${edrStatus.quarantine === 'pending' ? styles.loading : ''}`}
                                                    onClick={handleQuarantineFile}
                                                    disabled={edrStatus.quarantine === 'pending' || edrStatus.quarantine === 'success' || !(matchedEvent.filePath || matchedEvent.processPath)}
                                                    title={!(matchedEvent.filePath || matchedEvent.processPath) ? 'No file path associated with this alert' : ''}
                                                >
                                                    <XCircle size={16} />
                                                    {edrStatus.quarantine === 'pending' ? 'Quarantining...' : edrStatus.quarantine === 'success' ? 'File Quarantined ✓' : 'Quarantine File'}
                                                </button>

                                                {onDismiss && (
                                                    <button
                                                        className={`${styles.edrBtn} ${styles.dismissBtn}`}
                                                        onClick={() => onDismiss(alert)}
                                                        disabled={isDismissed}
                                                    >
                                                        <Check size={16} />
                                                        {isDismissed ? 'Alert Dismissed' : 'Dismiss Alert'}
                                                    </button>
                                                )}
                                            </div>

                                            {edrMessage && (
                                                <div className={`${styles.edrFeedback} ${edrMessage.includes('failed') || edrMessage.includes('Failed') ? styles.edrFeedbackError : styles.edrFeedbackSuccess}`}>
                                                    {edrMessage}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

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

                                        {/* SHAP Explainability force plot */}
                                        {ctx.ml_explanation && Array.isArray(ctx.ml_explanation) && ctx.ml_explanation.length > 0 && (
                                            <div className={styles.shapContainer}>
                                                <h4 className={styles.shapTitle}>🔬 AI Feature Attribution (SHAP Top 5)</h4>
                                                <div className={styles.shapList}>
                                                    {ctx.ml_explanation.map((item: any, idx: number) => {
                                                        const val = item.shap_value || 0;
                                                        const isPositive = val >= 0;
                                                        const absVal = Math.abs(val);
                                                        
                                                        // Assume max value for styling scale is either 0.5 or max in explanation to avoid tiny bars
                                                        const maxVal = Math.max(...ctx.ml_explanation.map((i: any) => Math.abs(i.shap_value || 0)), 0.1);
                                                        const widthPercent = Math.min(50, (absVal / maxVal) * 50);
                                                        
                                                        return (
                                                            <div key={idx} className={styles.shapRow}>
                                                                <span className={styles.shapLabel} title={item.feature}>{item.feature}</span>
                                                                <div className={styles.shapBarWrapper}>
                                                                    <div className={styles.shapCenterLine} />
                                                                    <div 
                                                                        className={`${styles.shapBar} ${isPositive ? styles.shapBarPositive : styles.shapBarNegative}`}
                                                                        style={{ 
                                                                            width: `${widthPercent}%`,
                                                                        }}
                                                                    />
                                                                </div>
                                                                <span className={`${styles.shapValue} ${isPositive ? styles.shapValuePositive : styles.shapValueNegative}`}>
                                                                    {isPositive ? '+' : ''}{val.toFixed(4)}
                                                                </span>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Analyst ML Feedback Section */}
                                {ctx.detection_source === 'ml' && alert.status === 'needs_review' && (
                                    <div className={`${styles.card} ${styles.feedbackCard}`}>
                                        <div className={styles.cardHeader}>
                                            <Cpu className={styles.cardIconTeal} size={18} />
                                            <h3 className={styles.cardTitle}>🔬 ML Analyst Feedback Loop</h3>
                                            <span className={styles.confidenceBadge} style={{ color: '#f59e0b', borderColor: 'rgba(245, 158, 11, 0.3)' }}>Triage Queue</span>
                                        </div>
                                        <div className={styles.cardBody}>
                                            <p className={styles.guideIntro} style={{ marginBottom: '12px' }}>
                                                As an analyst, your feedback directly trains and refines the ML detection model. Select a verdict to submit this event to the active learning dataset:
                                            </p>

                                            {feedbackLabel === null ? (
                                                <div className={styles.feedbackButtons}>
                                                    <button 
                                                        className={`${styles.feedbackBtn} ${styles.confirmThreat}`}
                                                        onClick={() => setFeedbackLabel('true_positive')}
                                                    >
                                                        🔴 Confirm Threat
                                                    </button>
                                                    <button 
                                                        className={`${styles.feedbackBtn} ${styles.markFalsePositive}`}
                                                        onClick={() => setFeedbackLabel('false_positive')}
                                                    >
                                                        ✅ Mark False Positive
                                                    </button>
                                                    <button 
                                                        className={`${styles.feedbackBtn} ${styles.escalate}`}
                                                        onClick={() => setFeedbackLabel('uncertain')}
                                                    >
                                                        ❓ Escalate / Uncertain
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className={styles.feedbackConfirmForm}>
                                                    <div className={styles.feedbackFormHeader}>
                                                        <strong>Confirm Verdict: </strong>
                                                        <span className={
                                                            feedbackLabel === 'true_positive' ? styles.verdictTP 
                                                            : feedbackLabel === 'false_positive' ? styles.verdictFP 
                                                            : styles.verdictUncertain
                                                        }>
                                                            {feedbackLabel === 'true_positive' ? '🔴 True Positive' 
                                                             : feedbackLabel === 'false_positive' ? '✅ False Positive' 
                                                             : '❓ Uncertain / Escalate'}
                                                        </span>
                                                    </div>
                                                    
                                                    <textarea
                                                        className={styles.feedbackTextarea}
                                                        placeholder="Provide analyst notes (optional) - why did you choose this verdict?"
                                                        value={feedbackNotes}
                                                        onChange={(e) => setFeedbackNotes(e.target.value)}
                                                        rows={3}
                                                    />
                                                    
                                                    <div className={styles.feedbackConfirmActions}>
                                                        <button 
                                                            className="btn btn-secondary" 
                                                            onClick={() => { setFeedbackLabel(null); setFeedbackNotes(''); }}
                                                            disabled={isFeedbackSubmitting}
                                                        >
                                                            Cancel
                                                        </button>
                                                        <button 
                                                            className={`btn ${
                                                                feedbackLabel === 'true_positive' ? 'btn-danger' 
                                                                : feedbackLabel === 'false_positive' ? 'btn-success' 
                                                                : 'btn-primary'
                                                            }`}
                                                            onClick={handleFeedbackSubmit}
                                                            disabled={isFeedbackSubmitting}
                                                        >
                                                            {isFeedbackSubmitting ? 'Submitting...' : 'Submit Verdict'}
                                                        </button>
                                                    </div>
                                                </div>
                                            )}

                                            {feedbackResult && (
                                                <div className={`${styles.feedbackToast} ${
                                                    feedbackResult.type === 'success' ? styles.toastSuccess : styles.toastError
                                                }`}>
                                                    {feedbackResult.type === 'success' ? '✓ ' : '✗ '}
                                                    {feedbackResult.message}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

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

                                {/* Incident Audit History */}
                                <div className={styles.card}>
                                    <div className={styles.cardHeader}>
                                        <BookOpen className={styles.cardIconTeal} size={18} />
                                        <h3 className={styles.cardTitle}>Incident Audit History</h3>
                                    </div>
                                    <div className={styles.cardBody}>
                                        <div className={styles.auditTimeline}>
                                            <div className={styles.auditStep}>
                                                <div className={styles.auditBullet}></div>
                                                <div className={styles.auditDetails}>
                                                    <span className={styles.auditAction}>Incident Detected & Logged</span>
                                                    <span className={styles.auditTime}>{new Date(alert.timestamp).toLocaleString()}</span>
                                                </div>
                                            </div>
                                            {alert.acknowledgedBy && (
                                                <div className={styles.auditStep}>
                                                    <div className={styles.auditBulletGreen}></div>
                                                    <div className={styles.auditDetails}>
                                                        <span className={styles.auditAction}>Acknowledged by <strong>{alert.acknowledgedBy}</strong></span>
                                                        <span className={styles.auditTime}>{alert.acknowledgedAt ? new Date(alert.acknowledgedAt).toLocaleString() : ''}</span>
                                                    </div>
                                                </div>
                                            )}
                                            {alert.dismissedBy && (
                                                <div className={styles.auditStep}>
                                                    <div className={styles.auditBulletRed}></div>
                                                    <div className={styles.auditDetails}>
                                                        <span className={styles.auditAction}>Dismissed by <strong>{alert.dismissedBy}</strong></span>
                                                        <span className={styles.auditTime}>{alert.dismissedAt ? new Date(alert.dismissedAt).toLocaleString() : ''}</span>
                                                    </div>
                                                </div>
                                            )}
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

                                {/* MITRE ATT&CK Mapping */}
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
                    
                    {onDismiss && (
                        <button
                            className="btn btn-warning"
                            onClick={() => setShowExclusionModal(true)}
                            disabled={isActioning || isDismissed || alert.status === 'suppressed' as string}
                            style={{
                                backgroundColor: '#f59e0b',
                                color: '#0d1527',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                border: 'none',
                                cursor: isDismissed ? 'not-allowed' : 'pointer',
                                opacity: isDismissed ? 0.6 : 1
                            }}
                        >
                            <Shield size={15} />
                            {isDismissed ? 'FP Filter Active' : 'Mark as False Positive'}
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

            {/* Exclusion Draft Modal */}
            <ExclusionDraftModal
                alertId={alert.id}
                isOpen={showExclusionModal}
                onClose={() => setShowExclusionModal(false)}
                onConfirm={async () => {
                    if (onDismiss) {
                        await onDismiss(alert);
                    }
                    onClose();
                }}
            />
        </div>
    );
}
