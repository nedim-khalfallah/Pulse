// @ts-nocheck
'use client';

import { useState, useEffect } from 'react';
import { Play, Flame, Zap, AlertTriangle, CheckCircle, Server, Activity, Terminal, Shield, ArrowRight, XCircle } from 'lucide-react';
import { sensorsService, alertsService } from '@/lib/api-services';
import apiClient from '@/lib/api-client';
import styles from './simulator.module.css';
import { useTranslation } from '@/i18n/provider';

interface SimulationStep {
    id: number;
    text: string;
    status: 'pending' | 'running' | 'success' | 'failed';
    details?: string;
}

export default function SimulatorPage() {
    const { t } = useTranslation();
    const [sensors, setSensors] = useState<any[]>([]);
    const [selectedSensorId, setSelectedSensorId] = useState<string>('');
    const [simType, setSimType] = useState<string>('canary');
    const [isLoadingSensors, setIsLoadingSensors] = useState(true);
    const [isSimulating, setIsSimulating] = useState(false);
    const [simLog, setSimLog] = useState<string[]>([]);
    const [steps, setSteps] = useState<SimulationStep[]>([]);
    const [simSuccess, setSimSuccess] = useState<boolean | null>(null);

    useEffect(() => {
        fetchSensors();
    }, []);

    async function fetchSensors() {
        try {
            const data = await sensorsService.getSensors();
            // Filter only active pulse-agent sensors
            const activeAgents = data.filter(s => s.status === 'online' || s.status === 'active');
            setSensors(activeAgents);
            if (activeAgents.length > 0) {
                setSelectedSensorId(activeAgents[0].id);
            }
        } catch (error) {
            console.error(t('simulator.errors.fetchSensorsFailed'), error);
        } finally {
            setIsLoadingSensors(false);
        }
    }

    const runSimulation = async () => {
        if (!selectedSensorId) return;
        setIsSimulating(true);
        setSimSuccess(null);
        setSimLog([]);
        
        // Zero hyphen text steps
        const initialSteps: SimulationStep[] = [
            { id: 1, text: t('simulator.steps.resolvingEndpoint'), status: 'running' },
            { id: 2, text: t('simulator.steps.packagingPayload'), status: 'pending' },
            { id: 3, text: t('simulator.steps.transmittingCommand'), status: 'pending' },
            { id: 4, text: t('simulator.steps.agentExecuting'), status: 'pending' },
            { id: 5, text: t('simulator.steps.awaitingTelemetry'), status: 'pending' },
        ];
        setSteps(initialSteps);

        const addLog = (msg: string) => {
            setSimLog(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
        };

        try {
            // Step 1: Resolve target
            addLog(t('simulator.logs.initializingSession'));
            const targetSensor = sensors.find(s => s.id === selectedSensorId);
            addLog(t('simulator.logs.targetResolved', { 
                hostname: targetSensor?.hostname || t('simulator.unknown'), 
                id: selectedSensorId 
            }));
            await new Promise(r => setTimeout(r, 800));
            setSteps(prev => prev.map(s => s.id === 1 ? { ...s, status: 'success' } : s.id === 2 ? { ...s, status: 'running' } : s));

            // Step 2: Package payload
            addLog(t('simulator.logs.typeSelected', { type: simType.toUpperCase() }));
            addLog(t('simulator.logs.packagingCommand', { details: `{ command: "simulate", type: "${simType}" }` }));
            await new Promise(r => setTimeout(r, 600));
            setSteps(prev => prev.map(s => s.id === 2 ? { ...s, status: 'success' } : s.id === 3 ? { ...s, status: 'running' } : s));

            // Step 3: Call backend to trigger command via MQTT
            addLog(t('simulator.logs.dispatchingPayload'));
            const res = await apiClient.post('/simulate', {
                sensorId: selectedSensorId,
                type: simType,
            });

            addLog(t('simulator.logs.backendResponse', { data: JSON.stringify(res.data) }));
            addLog(t('simulator.logs.mqttPublished', { topic: `pulse/agents/${selectedSensorId}/commands` }));
            await new Promise(r => setTimeout(r, 1000));
            setSteps(prev => prev.map(s => s.id === 3 ? { ...s, status: 'success' } : s.id === 4 ? { ...s, status: 'running' } : s));

            // Step 4: Agent executes
            addLog(t('simulator.logs.agentReceived'));
            if (simType === 'canary') {
                addLog(t('simulator.logs.canaryDrill'));
            } else if (simType === 'deception') {
                addLog(t('simulator.logs.deceptionDrill'));
            } else if (simType === 'dns') {
                // Zero hyphen domain
                addLog(t('simulator.logs.dnsDrill'));
            }

            await new Promise(r => setTimeout(r, 1500));
            setSteps(prev => prev.map(s => s.id === 4 ? { ...s, status: 'success' } : s.id === 5 ? { ...s, status: 'running' } : s));

            // Step 5: Wait for telemetry / poll alerts
            addLog(t('simulator.logs.pollingAlerts'));
            let confirmed = false;
            let retries = 5;

            while (retries > 0 && !confirmed) {
                await new Promise(r => setTimeout(r, 1500));
                const alertsRes = await alertsService.getAlerts({ pageSize: 10, page: 1 });
                const recentAlerts = alertsRes.alerts;

                // Look for a recent alert generated within the last 25 seconds matching our type
                const matchingAlert = recentAlerts.find(a => {
                    const ageSeconds = (Date.now() - new Date(a.detectedAt || a.createdAt).getTime()) / 1000;
                    if (ageSeconds > 25) return false;

                    const titleLower = a.title.toLowerCase();
                    const descLower = (a.description || '').toLowerCase();
                    
                    if (simType === 'canary') {
                        return titleLower.includes('canary') || descLower.includes('canary');
                    } else if (simType === 'deception') {
                        return titleLower.includes('decoy') || descLower.includes('decoy') || titleLower.includes('deception') || descLower.includes('honey');
                    } else if (simType === 'dns') {
                        return titleLower.includes('dns') || descLower.includes('dns') || titleLower.includes('blacklisted') || descLower.includes('blacklisted') || titleLower.includes('intel') || descLower.includes('sinkhole');
                    }
                    return false;
                });

                if (matchingAlert) {
                    confirmed = true;
                    addLog(t('simulator.logs.confirmedAlert', { id: matchingAlert.id, title: matchingAlert.title }));
                    addLog(t('simulator.logs.incidentDetails', { description: matchingAlert.description }));
                    addLog(t('simulator.logs.responseBehavior'));
                    setSteps(prev => prev.map(s => s.id === 5 ? { ...s, status: 'success', details: matchingAlert.title } : s));
                    break;
                } else {
                    retries--;
                    addLog(t('simulator.logs.waitingTelemetry', { retries }));
                }
            }

            if (confirmed) {
                setSimSuccess(true);
                addLog(t('simulator.logs.sessionFinalizedSuccess'));
            } else {
                addLog(t('simulator.logs.telemetryTimeout'));
                setSteps(prev => prev.map(s => s.id === 5 ? { ...s, status: 'failed', details: t('simulator.steps.telemetryTimeout') } : s));
                setSimSuccess(false);
            }

        } catch (err) {
            console.error(t('simulator.errors.simulationError'), err);
            addLog(t('simulator.logs.errorRunningSimulation', { error: err.message || String(err) }));
            setSteps(prev => prev.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s));
            setSimSuccess(false);
        } finally {
            setIsSimulating(false);
        }
    };

    return (
        <div className={styles.page}>
            {/* Unified Page Header */}
            <div className={styles.header}>
                <div className={styles.titleContainer}>
                    <h1 className={styles.pageTitle}>{t('simulator.title')}</h1>
                    <p className={styles.pageSubtitle}>
                        {t('simulator.subtitle')}
                    </p>
                </div>
            </div>

            <div className={styles.grid}>
                {/* ── Left Side: Controls ────────────────────────────────── */}
                <div className={styles.card}>
                    <h2 className={styles.cardTitle}>
                        <Activity size={18} />
                        {t('simulator.configureTitle')}
                    </h2>
                    
                    <div className={styles.formGroup}>
                        <label className={styles.label}>{t('simulator.selectTargetLabel')}</label>
                        {isLoadingSensors ? (
                            <div className={styles.loadingText}>{t('simulator.fetchingSensors')}</div>
                        ) : sensors.length === 0 ? (
                            <div className={styles.errorBanner}>
                                <AlertTriangle size={16} />
                                {t('simulator.noActiveSensors')}
                            </div>
                        ) : (
                            <select
                                className={styles.select}
                                value={selectedSensorId}
                                onChange={(e) => setSelectedSensorId(e.target.value)}
                                disabled={isSimulating}
                            >
                                {sensors.map(s => (
                                    <option key={s.id} value={s.id}>
                                        {t('simulator.sensorOptionText', { hostname: s.hostname, ip: s.ipAddress || t('simulator.unknown'), id: s.id.slice(0, 8) })}
                                    </option>
                                ))}
                            </select>
                        )}
                    </div>

                    <div className={styles.formGroup}>
                        <label className={styles.label}>{t('simulator.chooseVectorLabel')}</label>
                        <div className={styles.vectorsGrid}>
                            {/* Canary */}
                            <div 
                                className={`${styles.vectorCard} ${simType === 'canary' ? styles.vectorCardActive : ''}`}
                                onClick={() => !isSimulating && setSimType('canary')}
                            >
                                <div className={styles.vectorHeader}>
                                    <Flame className={styles.vectorIcon} size={20} />
                                    <span className={styles.vectorTitle}>{t('simulator.vectorCanaryTitle')}</span>
                                </div>
                                <p className={styles.vectorDesc}>
                                    {t('simulator.vectorCanaryDesc')}
                                </p>
                            </div>

                            {/* Honey Token */}
                            <div 
                                className={`${styles.vectorCard} ${simType === 'deception' ? styles.vectorCardActive : ''}`}
                                onClick={() => !isSimulating && setSimType('deception')}
                            >
                                <div className={styles.vectorHeader}>
                                    <Shield className={styles.vectorIcon} size={20} />
                                    <span className={styles.vectorTitle}>{t('simulator.vectorDeceptionTitle')}</span>
                                </div>
                                <p className={styles.vectorDesc}>
                                    {t('simulator.vectorDeceptionDesc')}
                                </p>
                            </div>

                            {/* DNS Sinkhole */}
                            <div 
                                className={`${styles.vectorCard} ${simType === 'dns' ? styles.vectorCardActive : ''}`}
                                onClick={() => !isSimulating && setSimType('dns')}
                            >
                                <div className={styles.vectorHeader}>
                                    <Zap className={styles.vectorIcon} size={20} />
                                    <span className={styles.vectorTitle}>{t('simulator.vectorDnsTitle')}</span>
                                </div>
                                <p className={styles.vectorDesc}>
                                    {t('simulator.vectorDnsDesc')}
                                </p>
                            </div>
                        </div>
                    </div>

                    <button
                        className={styles.runBtn}
                        onClick={runSimulation}
                        disabled={isSimulating || !selectedSensorId}
                    >
                        <Play size={16} />
                        {isSimulating ? t('simulator.simulationRunning') : t('simulator.executeFireDrill')}
                    </button>
                </div>

                {/* ── Right Side: Live Output & Status Tracker ─────── */}
                <div className={styles.card}>
                    <h2 className={styles.cardTitle}>
                        <Terminal size={18} />
                        {t('simulator.liveLogTitle')}
                    </h2>

                    {steps.length > 0 && (
                        <div className={styles.stepsContainer}>
                            {steps.map(step => (
                                <div key={step.id} className={styles.stepRow}>
                                    <div className={`${styles.stepIndicator} ${styles[step.status]}`}>
                                        {step.status === 'success' ? '✓' : step.status === 'failed' ? '✗' : step.id}
                                    </div>
                                    <div className={styles.stepInfo}>
                                        <div className={styles.stepText}>{step.text}</div>
                                        {step.details && <div className={styles.stepDetails}>{step.details}</div>}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    <div className={styles.terminal}>
                        {simLog.length === 0 ? (
                            <div className={styles.terminalPlaceholder}>
                                &gt; {t('simulator.terminalPlaceholder')}
                            </div>
                        ) : (
                            simLog.map((log, idx) => (
                                <div key={idx} className={styles.logLine}>{log}</div>
                            ))
                        )}
                    </div>

                    {simSuccess !== null && (
                        <div className={`${styles.resultBanner} ${simSuccess ? styles.resultBannerSuccess : styles.resultBannerFailed}`}>
                            {simSuccess ? (
                                <>
                                    <CheckCircle size={24} />
                                    <div>
                                        <h3 className={styles.resultTitle}>{t('simulator.resultSuccessTitle')}</h3>
                                        <p className={styles.resultDesc}>
                                            {t('simulator.resultSuccessDesc')}
                                        </p>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <XCircle size={24} />
                                    <div>
                                        <h3 className={styles.resultTitle}>{t('simulator.resultWarningTitle')}</h3>
                                        <p className={styles.resultDesc}>
                                            {t('simulator.resultWarningDesc')}
                                        </p>
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

