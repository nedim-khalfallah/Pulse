'use client';

import { Info, Shield, Scale, Book, HelpCircle } from 'lucide-react';
import styles from './help.module.css';

export default function HelpPage() {
    return (
        <div className={styles.container}>
            <header className={styles.header}>
                <h1 className={styles.title}>Help & About</h1>
                <p className={styles.subtitle}>
                    System information, capabilities, and terminology guide for VetraGuard.
                </p>
            </header>

            <div className={styles.content}>

                {/* System Overview */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Shield className={styles.icon} size={24} />
                        <h2>System Overview</h2>
                    </div>
                    <div className={styles.description}>
                        <p>
                            VetraGuard is an advanced Intrusion Detection System (IDS) designed to provide visibility into network and host-based threats.
                            It combines deterministic rules with behavioral analysis to identify anomalies across your infrastructure.
                        </p>
                        <p>
                            The system operates by collecting telemetry from lightweight sensors deployed on hosts and network monitoring points.
                            This data is analyzed in real-time by a central detection engine to identify patterns indicative of malicious activity.
                        </p>
                    </div>
                </section>

                {/* Capabilities & Limitations */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Scale className={styles.icon} size={24} />
                        <h2>Capabilities & Limitations</h2>
                    </div>
                    <div className={styles.comparisonGrid}>
                        <div className={styles.capabilityCard}>
                            <h3>What VetraGuard Can Do</h3>
                            <ul>
                                <li>Detect known attack signatures and payloads</li>
                                <li>Identify anomalous network traffic patterns</li>
                                <li>Monitor file integrity variances on critical systems</li>
                                <li>Correlate events across multiple sensors</li>
                                <li>Generate AI-assisted security summaries</li>
                            </ul>
                        </div>
                        <div className={`${styles.capabilityCard} ${styles.limitations}`}>
                            <h3>What It Cannot Do</h3>
                            <ul>
                                <li>Automatically block malicious traffic (IDS only, not IPS)</li>
                                <li>Decrypt SSL/TLS traffic without defined keys</li>
                                <li>Guarantee 100% detection of zero-day exploits</li>
                                <li>Replace human decision-making in critical incidents</li>
                                <li>Execute remediation commands on endpoints</li>
                            </ul>
                        </div>
                    </div>
                </section>

                {/* Glossary */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Book className={styles.icon} size={24} />
                        <h2>Glossary</h2>
                    </div>
                    <div className={styles.glossaryGrid}>
                        <div className={styles.term}>
                            <dt>Telemetry</dt>
                            <dd>Raw data collected from sensors (packets, logs, metrics) used for analysis.</dd>
                        </div>
                        <div className={styles.term}>
                            <dt>Detection Engine</dt>
                            <dd>The central processing unit that analyzes incoming telemetry against defined rules.</dd>
                        </div>
                        <div className={styles.term}>
                            <dt>SLM (Small Language Model)</dt>
                            <dd>Local AI model used to generate human-readable narratives from alert data.</dd>
                        </div>
                        <div className={styles.term}>
                            <dt>Host Sensor</dt>
                            <dd>Agent deployed on endpoints to monitor system-level activity and file integrity.</dd>
                        </div>
                        <div className={styles.term}>
                            <dt>Network Sensor</dt>
                            <dd>Passive monitoring component that inspects network traffic flows and packet data.</dd>
                        </div>
                    </div>
                </section>

                {/* Version Info */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Info className={styles.icon} size={24} />
                        <h2>System Information</h2>
                    </div>
                    <div className={styles.versionInfo}>
                        <div className={styles.versionRow}>
                            <span>Dashboard Version</span>
                            <span className={styles.versionNumber}>v1.2.0</span>
                        </div>
                        <div className={styles.versionRow}>
                            <span>Detection Engine</span>
                            <span className={styles.versionNumber}>v2.4.1</span>
                        </div>
                        <div className={styles.versionRow}>
                            <span>Sensor Protocol</span>
                            <span className={styles.versionNumber}>v3.0</span>
                        </div>
                    </div>
                </section>

            </div>
        </div>
    );
}
