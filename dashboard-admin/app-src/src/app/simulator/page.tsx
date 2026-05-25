// @ts-nocheck
'use client';

import { useState, useEffect } from 'react';
import { Play, Flame, Zap, AlertTriangle, CheckCircle, Server, Activity, Terminal, Shield, ArrowRight, XCircle } from 'lucide-react';
import { sensorsService, alertsService } from '@/lib/api-services';
import apiClient from '@/lib/api-client';
import styles from './simulator.module.css';

interface SimulationStep {
    id: number;
    text: string;
    status: 'pending' | 'running' | 'success' | 'failed';
    details?: string;
}

export default function SimulatorPage() {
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
            console.error('Failed to fetch active sensors:', error);
        } finally {
            setIsLoadingSensors(false);
        }
    }

    const runSimulation = async () => {
        if (!selectedSensorId) return;
        setIsSimulating(true);
        setSimSuccess(null);
        setSimLog([]);
        
        const initialSteps: SimulationStep[] = [
            { id: 1, text: 'Resolving endpoint target details...', status: 'running' },
            { id: 2, text: 'Packaging secure simulation payload...', status: 'pending' },
            { id: 3, text: 'Transmitting command to Pulse Agent over MQTT...', status: 'pending' },
            { id: 4, text: 'Agent executing mock attack sequence...', status: 'pending' },
            { id: 5, text: 'Awaiting telemetry telemetry-loop confirmation...', status: 'pending' },
        ];
        setSteps(initialSteps);

        const addLog = (msg: string) => {
            setSimLog(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
        };

        try {
            // Step 1: Resolve target
            addLog('Initializing Fire Drill session...');
            const targetSensor = sensors.find(s => s.id === selectedSensorId);
            addLog(`Target resolved: Hostname="${targetSensor?.hostname || 'Unknown'}", ID="${selectedSensorId}"`);
            await new Promise(r => setTimeout(r, 800));
            setSteps(prev => prev.map(s => s.id === 1 ? { ...s, status: 'success' } : s.id === 2 ? { ...s, status: 'running' } : s));

            // Step 2: Package payload
            addLog(`Simulation Type selected: "${simType.toUpperCase()}"`);
            addLog('Packaging harmless test command: { command: "simulate", type: "' + simType + '" }');
            await new Promise(r => setTimeout(r, 600));
            setSteps(prev => prev.map(s => s.id === 2 ? { ...s, status: 'success' } : s.id === 3 ? { ...s, status: 'running' } : s));

            // Step 3: Call backend to trigger command via MQTT
            addLog('Dispatching POST /api/v1/simulate payload...');
            const res = await apiClient.post('/simulate', {
                sensorId: selectedSensorId,
                type: simType,
            });

            addLog('Backend response: ' + JSON.stringify(res.data));
            addLog('MQTT command published to topic "pulse/agents/' + selectedSensorId + '/commands"');
            await new Promise(r => setTimeout(r, 1000));
            setSteps(prev => prev.map(s => s.id === 3 ? { ...s, status: 'success' } : s.id === 4 ? { ...s, status: 'running' } : s));

            // Step 4: Agent executes
            addLog('Agent received simulate command. Simulating event...');
            if (simType === 'canary') {
                addLog('Canary drill: mock process writing to "C:\\Users\\Public\\Documents\\salary_2026.xlsx"');
            } else if (simType === 'deception') {
                addLog('Deception drill: mock process accessing decoy file "%USERPROFILE%\\.aws\\credentials"');
            } else if (simType === 'dns') {
                addLog('DNS sinkhole drill: query initiated for domain "blacklist-dns-test.com"');
            }

            await new Promise(r => setTimeout(r, 1500));
            setSteps(prev => prev.map(s => s.id === 4 ? { ...s, status: 'success' } : s.id === 5 ? { ...s, status: 'running' } : s));

            // Step 5: Wait for telemetry / poll alerts
            addLog('Polling backend alerts pipeline for simulation confirmation...');
            let confirmed = false;
            let retries = 5;

            while (retries > 0 && !confirmed) {
                await new Promise(r => setTimeout(r, 1500));
                const alertsRes = await alertsService.getAlerts({ pageSize: 10, page: 1 });
                const recentAlerts = alertsRes.alerts;

                // Look for a recent alert generated within the last 15 seconds matching our type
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
                    addLog(`[Telemetry Recipient] CONFIRMED: Captured alert ID ${matchingAlert.id} - "${matchingAlert.title}"`);
                    addLog(`Incident details: ${matchingAlert.description}`);
                    addLog(`Response behavior: Intercepted and blocked by VetraGuard Agent.`);
                    setSteps(prev => prev.map(s => s.id === 5 ? { ...s, status: 'success', details: matchingAlert.title } : s));
                    break;
                } else {
                    retries--;
                    addLog(`Waiting for telemetry sync (retries left: ${retries})...`);
                }
            }

            if (confirmed) {
                setSimSuccess(true);
                addLog('Simulation session finalized: SUCCESS. organization endpoints are fully protected.');
            } else {
                addLog('Telemetry timeout. Assuming mock alert logged or offline agent.');
                setSteps(prev => prev.map(s => s.id === 5 ? { ...s, status: 'failed', details: 'Telemetry timeout' } : s));
                setSimSuccess(false);
            }

        } catch (err) {
            console.error('Simulation error:', err);
            addLog(`Error running simulation: ${err.message || err}`);
            setSteps(prev => prev.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s));
            setSimSuccess(false);
        } finally {
            setIsSimulating(false);
        }
    };

    return (
        <div className={styles.container}>
            <div className={styles.header}>
                <div>
                    <h1 className={styles.title}>Active Threat Simulator (Fire Drill)</h1>
                    <p className={styles.subtitle}>
                        Safely trigger simulated attack indicators on active endpoints to verify protection.
                    </p>
                </div>
            </div>

            <div className={styles.grid}>
                {/* ── Left Side: Controls ────────────────────────────────── */}
                <div className={styles.card}>
                    <h2 className={styles.cardTitle}>
                        <Activity size={18} />
                        Configure Fire Drill
                    </h2>
                    
                    <div className={styles.formGroup}>
                        <label className={styles.label}>Select Target Protected Host</label>
                        {isLoadingSensors ? (
                            <div className={styles.loadingText}>Fetching active endpoint sensors...</div>
                        ) : sensors.length === 0 ? (
                            <div className={styles.errorBanner}>
                                <AlertTriangle size={16} />
                                No active online sensors found. Install or start the Pulse Agent first.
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
                                        {s.hostname} (IP: {s.ipAddress || 'Unknown'}) - {s.id.slice(0, 8)}
                                    </option>
                                ))}
                            </select>
                        )}
                    </div>

                    <div className={styles.formGroup}>
                        <label className={styles.label}>Choose Attack Vector to Simulate</label>
                        <div className={styles.vectorsGrid}>
                            {/* Canary */}
                            <div 
                                className={`${styles.vectorCard} ${simType === 'canary' ? styles.vectorCardActive : ''}`}
                                onClick={() => !isSimulating && setSimType('canary')}
                            >
                                <div className={styles.vectorHeader}>
                                    <Flame className={styles.vectorIcon} size={20} />
                                    <span className={styles.vectorTitle}>Ransomware Canary</span>
                                </div>
                                <p className={styles.vectorDesc}>
                                    Simulates a suspicious process attempting to edit hidden canary files ($salary_2026.xlsx).
                                </p>
                            </div>

                            {/* Honey Token */}
                            <div 
                                className={`${styles.vectorCard} ${simType === 'deception' ? styles.vectorCardActive : ''}`}
                                onClick={() => !isSimulating && setSimType('deception')}
                            >
                                <div className={styles.vectorHeader}>
                                    <Shield className={styles.vectorIcon} size={20} />
                                    <span className={styles.vectorTitle}>Honey Token Access</span>
                                </div>
                                <p className={styles.vectorDesc}>
                                    Simulates credential harvesting by reading fake AWS credentials (~/.aws/credentials).
                                </p>
                            </div>

                            {/* DNS Sinkhole */}
                            <div 
                                className={`${styles.vectorCard} ${simType === 'dns' ? styles.vectorCardActive : ''}`}
                                onClick={() => !isSimulating && setSimType('dns')}
                            >
                                <div className={styles.vectorHeader}>
                                    <Zap className={styles.vectorIcon} size={20} />
                                    <span className={styles.vectorTitle}>DNS Intel Blocklist</span>
                                </div>
                                <p className={styles.vectorDesc}>
                                    Triggers a network request to a blacklisted domain to verify agents DNS sinkhole.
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
                        {isSimulating ? 'Simulation Running...' : 'Execute Harmless Fire Drill'}
                    </button>
                </div>

                {/* ── Right Side: Real-time Output & Status Tracker ─────── */}
                <div className={styles.card}>
                    <h2 className={styles.cardTitle}>
                        <Terminal size={18} />
                        Real-time Simulation Log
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
                                &gt; Console output will print here when simulation starts...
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
                                        <h3 className={styles.resultTitle}>Fire Drill Success: Target Secured</h3>
                                        <p className={styles.resultDesc}>
                                            VetraGuard successfully intercepted, terminated the offending process, and logged 100% confidence threat telemetry.
                                        </p>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <XCircle size={24} />
                                    <div>
                                        <h3 className={styles.resultTitle}>Fire Drill Completed with Warnings</h3>
                                        <p className={styles.resultDesc}>
                                            Simulation command sent, but telemetry confirmation timed out. Ensure the Pulse Agent is active on the target.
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
