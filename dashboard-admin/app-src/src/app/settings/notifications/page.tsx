'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, Bell, Mail, Shield, Smartphone, Zap } from 'lucide-react';
import styles from './notifications.module.css';

export default function NotificationSettingsPage() {
    // Default state
    const defaultPreferences = {
        pauseAll: false,
        alerts: {
            critical: { inApp: true, email: true },
            high: { inApp: true, email: true },
            medium: { inApp: true, email: false },
            low: { inApp: false, email: false },
        },
        system: {
            updates: { inApp: true, email: false },
            maintenance: { inApp: true, email: true },
        },
        reports: {
            daily: { inApp: true, email: false },
            weekly: { inApp: true, email: true },
        }
    };

    const [preferences, setPreferences] = useState(defaultPreferences);
    const [isLoaded, setIsLoaded] = useState(false);

    // Load from LocalStorage on mount
    useEffect(() => {
        const saved = localStorage.getItem('vetraguard_notifications');
        if (saved) {
            try {
                setPreferences(JSON.parse(saved));
            } catch (e) {
                console.error('Failed to parse saved preferences');
            }
        }
        setIsLoaded(true);
    }, []);

    // Save to LocalStorage on change
    useEffect(() => {
        if (isLoaded) {
            localStorage.setItem('vetraguard_notifications', JSON.stringify(preferences));
        }
    }, [preferences, isLoaded]);

    const toggleMain = () => {
        setPreferences(prev => ({ ...prev, pauseAll: !prev.pauseAll }));
    };

    const toggleSetting = (category: string, item: string, channel: 'inApp' | 'email') => {
        // @ts-ignore - dynamic access for demo simplicity
        setPreferences(prev => ({
            ...prev,
            [category]: {
                ...prev[category],
                [item]: {
                    ...prev[category][item],
                    [channel]: !prev[category][item][channel]
                }
            }
        }));
    };

    return (
        <div className={styles.container}>
            <header className={styles.header}>
                <Link href="/" className={styles.backLink}>
                    <ArrowLeft size={16} />
                    Back to Dashboard
                </Link>
                <div className={styles.titleWrapper}>
                    <h1 className={styles.title}>Notification Preferences</h1>
                    <p className={styles.subtitle}>Manage how and when you receive alerts and updates.</p>
                </div>
            </header>

            <div className={styles.content}>
                {/* Global Controls */}
                <section className={styles.section}>
                    <div className={styles.settingRow}>
                        <div className={styles.settingInfo}>
                            <h3>Pause all notifications</h3>
                            <p>Temporarily silence all alerts and notifications.</p>
                        </div>
                        <label className={styles.toggle}>
                            <input
                                type="checkbox"
                                checked={preferences.pauseAll}
                                onChange={toggleMain}
                            />
                            <span className={styles.slider}></span>
                        </label>
                    </div>
                </section>

                <div className={`${styles.mainSettings} ${preferences.pauseAll ? styles.disabled : ''}`}>

                    {/* Security Alerts */}
                    <section className={styles.section}>
                        <div className={styles.sectionHeader}>
                            <div className={styles.sectionIcon}><Shield size={20} /></div>
                            <h2>Security Alerts</h2>
                        </div>

                        <div className={styles.gridHeader}>
                            <span></span>
                            <div className={styles.channelHeader}>
                                <Bell size={16} /> In-App
                            </div>
                            <div className={styles.channelHeader}>
                                <Mail size={16} /> Email
                            </div>
                        </div>

                        {Object.entries(preferences.alerts).map(([severity, channels]) => (
                            <div key={severity} className={styles.settingGridRow}>
                                <div className={styles.rowLabel}>
                                    <span className={`${styles.severityDot} ${styles[severity]}`}></span>
                                    {severity.charAt(0).toUpperCase() + severity.slice(1)} Severity
                                </div>
                                <div className={styles.channelToggle}>
                                    <label className={styles.toggle}>
                                        <input
                                            type="checkbox"
                                            checked={channels.inApp}
                                            onChange={() => toggleSetting('alerts', severity, 'inApp')}
                                        />
                                        <span className={styles.slider}></span>
                                    </label>
                                </div>
                                <div className={styles.channelToggle}>
                                    <label className={styles.toggle}>
                                        <input
                                            type="checkbox"
                                            checked={channels.email}
                                            onChange={() => toggleSetting('alerts', severity, 'email')}
                                        />
                                        <span className={styles.slider}></span>
                                    </label>
                                </div>
                            </div>
                        ))}
                    </section>

                    {/* System Events */}
                    <section className={styles.section}>
                        <div className={styles.sectionHeader}>
                            <div className={styles.sectionIcon}><Zap size={20} /></div>
                            <h2>System Events</h2>
                        </div>

                        {Object.entries(preferences.system).map(([event, channels]) => (
                            <div key={event} className={styles.settingGridRow}>
                                <div className={styles.rowLabel}>
                                    {event.charAt(0).toUpperCase() + event.slice(1)}
                                </div>
                                <div className={styles.channelToggle}>
                                    <label className={styles.toggle}>
                                        <input
                                            type="checkbox"
                                            checked={channels.inApp}
                                            onChange={() => toggleSetting('system', event, 'inApp')}
                                        />
                                        <span className={styles.slider}></span>
                                    </label>
                                </div>
                                <div className={styles.channelToggle}>
                                    <label className={styles.toggle}>
                                        <input
                                            type="checkbox"
                                            checked={channels.email}
                                            onChange={() => toggleSetting('system', event, 'email')}
                                        />
                                        <span className={styles.slider}></span>
                                    </label>
                                </div>
                            </div>
                        ))}
                    </section>

                </div>
            </div>
        </div>
    );
}
