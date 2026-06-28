// @ts-nocheck
'use client';

import { useState, useEffect, useCallback } from 'react';
import { 
    Download, 
    Copy, 
    Check, 
    ArrowRight, 
    ShieldCheck, 
    RefreshCw,
    AlertCircle,
    Laptop
} from 'lucide-react';
import { sensorsService } from '@/lib/api-services';
import styles from './OnboardingWizard.module.css';

interface OnboardingWizardProps {
    onComplete: () => void;
}

export default function OnboardingWizard({ onComplete }: OnboardingWizardProps) {
    const [currentStep, setCurrentStep] = useState(1);
    const [token, setToken] = useState<string>('');
    const [isLoadingToken, setIsLoadingToken] = useState(true);
    const [tokenError, setTokenError] = useState<string | null>(null);
    const [copiedToken, setCopiedToken] = useState(false);
    const [copiedCmd, setCopiedCmd] = useState(false);
    
    // Pulse connection states
    const [detectedSensor, setDetectedSensor] = useState<any>(null);
    const [isPolling, setIsPolling] = useState(false);

    // 1. Fetch dynamic token on mount
    useEffect(() => {
        const fetchToken = async () => {
            try {
                setIsLoadingToken(true);
                const res = await sensorsService.generateProvisionToken();
                setToken(res.token);
                setTokenError(null);
            } catch (err) {
                console.error('Failed to generate provision token:', err);
                setTokenError('Failed to fetch a secure provisioning token. Please try again.');
            } finally {
                setIsLoadingToken(false);
            }
        };

        fetchToken();
    }, []);

    // 2. Set up polling for the first sensor once we reach Step 3
    useEffect(() => {
        if (currentStep !== 3 || detectedSensor) {
            setIsPolling(false);
            return;
        }

        setIsPolling(true);
        const pollInterval = setInterval(async () => {
            try {
                const list = await sensorsService.getSensors();
                if (list && list.length > 0) {
                    setDetectedSensor(list[0]);
                    clearInterval(pollInterval);
                    setIsPolling(false);
                }
            } catch (err) {
                console.error('Error polling for onboarding sensors:', err);
            }
        }, 3000);

        return () => {
            clearInterval(pollInterval);
            setIsPolling(false);
        };
    }, [currentStep, detectedSensor]);

    const handleCopyToken = () => {
        navigator.clipboard.writeText(token);
        setCopiedToken(true);
        setTimeout(() => setCopiedToken(false), 2000);
    };

    const handleCopyCmd = (cmd: string) => {
        navigator.clipboard.writeText(cmd);
        setCopiedCmd(true);
        setTimeout(() => setCopiedCmd(false), 2000);
    };

    const getProgressLineWidth = () => {
        if (detectedSensor) return '100%';
        if (currentStep === 1) return '0%';
        if (currentStep === 2) return '50%';
        return '80%';
    };

    const installerUrl = `/api/v1/download/agent`;

    const installCommand = `PulseAgent.exe /install /token ${token || '<YOUR_TOKEN>'}`;

    return (
        <div className={styles.overlay}>
            <div className={styles.modal}>
                {/* Header */}
                <div className={styles.header}>
                    <h2>Secure Your Organization</h2>
                    <p>Deploy the VetraGuard Pulse security agent to start monitoring your infrastructure.</p>
                </div>

                {/* Progress Indicators */}
                <div className={styles.stepsProgress}>
                    <div className={styles.stepsProgressLine}></div>
                    <div 
                        className={styles.stepsProgressLineActive} 
                        style={{ width: getProgressLineWidth() }}
                    ></div>
                    
                    <div className={`${styles.stepDot} ${currentStep >= 1 ? styles.stepDotActive : ''} ${currentStep > 1 ? styles.stepDotCompleted : ''}`}>
                        {currentStep > 1 ? <Check size={16} /> : '1'}
                    </div>
                    <div className={`${styles.stepDot} ${currentStep >= 2 ? styles.stepDotActive : ''} ${currentStep > 2 ? styles.stepDotCompleted : ''}`}>
                        {currentStep > 2 ? <Check size={16} /> : '2'}
                    </div>
                    <div className={`${styles.stepDot} ${currentStep >= 3 ? styles.stepDotActive : ''} ${detectedSensor ? styles.stepDotCompleted : ''}`}>
                        {detectedSensor ? <Check size={16} /> : '3'}
                    </div>
                </div>

                {/* Step Views */}
                {!detectedSensor ? (
                    <div className={styles.stepContent}>
                        {currentStep === 1 && (
                            <>
                                <h3 className={styles.stepTitle}>Step 1: Download the Pulse Security Agent</h3>
                                <p className={styles.stepDesc}>
                                    Download the lightweight, low-footprint C++ unified security agent binaries. The package includes the active detection engine and the integrity watchdog helper.
                                </p>
                                <div className={styles.downloadBox}>
                                    <Laptop size={32} color="var(--text-tertiary)" style={{ marginBottom: '8px' }} />
                                    <a 
                                        href={installerUrl} 
                                        download 
                                        className={styles.downloadBtn}
                                        onClick={() => setCurrentStep(2)}
                                    >
                                        <Download size={16} style={{ marginRight: '8px' }} />
                                        Download Windows Installer (.exe)
                                    </a>
                                </div>
                            </>
                        )}

                        {currentStep === 2 && (
                            <>
                                <h3 className={styles.stepTitle}>Step 2: Obtain Tenant Provisioning Token</h3>
                                <p className={styles.stepDesc}>
                                    This unique token authenticates the agent with your tenant workspace. Run the installer inside a command prompt using this token.
                                </p>
                                
                                {isLoadingToken ? (
                                    <div style={{ textAlign: 'center', padding: '12px' }}>
                                        <RefreshCw size={24} className={styles.spinning} />
                                        <p style={{ marginTop: '8px', fontSize: '12px' }}>Generating token...</p>
                                    </div>
                                ) : tokenError ? (
                                    <div style={{ color: 'var(--text-error)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <AlertCircle size={16} />
                                        <span>{tokenError}</span>
                                    </div>
                                ) : (
                                    <>
                                        <div className={styles.tokenWrapper}>
                                            <span className={styles.tokenText}>{token}</span>
                                            <button className={styles.copyBtn} onClick={handleCopyToken}>
                                                {copiedToken ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                                            </button>
                                        </div>
                                        <div className={styles.cmdBox}>
                                            <span style={{ userSelect: 'all' }}>{installCommand}</span>
                                            <button className={styles.copyBtn} onClick={() => handleCopyCmd(installCommand)}>
                                                {copiedCmd ? 'Copied' : 'Copy'}
                                            </button>
                                        </div>
                                    </>
                                )}
                            </>
                        )}

                        {currentStep === 3 && (
                            <div className={styles.radarContainer}>
                                <div className={styles.radarRing}>
                                    <div className={styles.radarDot}></div>
                                </div>
                                <h3 className={styles.stepTitle}>Waiting for Connection...</h3>
                                <p className={styles.stepDesc}>
                                    Install and launch the agent. Pulse will automatically send its first heartbeat packet to authenticate the secure channel.
                                </p>
                            </div>
                        )}
                    </div>
                ) : (
                    /* Success View */
                    <div className={styles.successContainer}>
                        <div className={styles.successCircle}>
                            <ShieldCheck size={36} />
                        </div>
                        <h3 className={styles.stepTitle}>Pulse Connection Established!</h3>
                        <p className={styles.stepDesc}>
                            The security agent has successfully registered and synced its configuration settings.
                        </p>
                        <div className={styles.successDetails}>
                            <div><strong>Device Hostname:</strong> {detectedSensor.hostname}</div>
                            <div><strong>IP Address:</strong> {detectedSensor.ipAddress || 'Dynamic'}</div>
                            <div><strong>Agent Version:</strong> {detectedSensor.agentVersion || 'v1.0.0'}</div>
                        </div>
                        <button className={styles.successBtn} onClick={onComplete}>
                            Go to Dashboard
                        </button>
                    </div>
                )}

                {/* Footer Controls */}
                {!detectedSensor && (
                    <div className={styles.footer}>
                        <button 
                            className={styles.backBtn}
                            onClick={() => setCurrentStep(prev => Math.max(1, prev - 1))}
                            disabled={currentStep === 1}
                            style={{ opacity: currentStep === 1 ? 0.3 : 1 }}
                        >
                            Back
                        </button>
                        {currentStep < 3 && (
                            <button 
                                className={styles.nextBtn}
                                onClick={() => setCurrentStep(prev => Math.min(3, prev + 1))}
                            >
                                Next Step
                                <ArrowRight size={14} style={{ marginLeft: '6px' }} />
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
