'use client';

import { Info, Shield, Scale, Book, HelpCircle } from 'lucide-react';
import { useTranslation } from '@/i18n/provider';
import styles from './help.module.css';

export default function HelpPage() {
    const { t } = useTranslation();

    return (
        <div className={styles.page}>
            <header className={styles.header}>
                <h1 className={styles.title}>{t('help.title')}</h1>
                <p className={styles.subtitle}>
                    {t('help.subtitle')}
                </p>
            </header>

            <div className={styles.content}>

                {/* System Overview */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Shield className={styles.icon} size={24} />
                        <h2>{t('help.systemOverviewTitle')}</h2>
                    </div>
                    <div className={styles.description}>
                        <p>
                            {t('help.systemOverviewDesc1')}
                        </p>
                        <p>
                            {t('help.systemOverviewDesc2')}
                        </p>
                        <p>
                            {t('help.systemOverviewDesc3')}
                        </p>
                        <p>
                            {t('help.systemOverviewDesc4')}
                        </p>
                    </div>
                </section>

                {/* Capabilities & Limitations */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Scale className={styles.icon} size={24} />
                        <h2>{t('help.capabilitiesTitle')}</h2>
                    </div>
                    <div className={styles.comparisonGrid}>
                        <div className={styles.capabilityCard}>
                            <h3>{t('help.whatPulseCanDo')}</h3>
                            <ul>
                                <li>{t('help.canDoItem1')}</li>
                                <li>{t('help.canDoItem2')}</li>
                                <li>{t('help.canDoItem3')}</li>
                                <li>{t('help.canDoItem4')}</li>
                                <li>{t('help.canDoItem5')}</li>
                            </ul>
                        </div>
                        <div className={`${styles.capabilityCard} ${styles.limitations}`}>
                            <h3>{t('help.whatPulseCannotDo')}</h3>
                            <ul>
                                <li>{t('help.cannotDoItem1')}</li>
                                <li>{t('help.cannotDoItem2')}</li>
                                <li>{t('help.cannotDoItem3')}</li>
                                <li>{t('help.cannotDoItem4')}</li>
                                <li>{t('help.cannotDoItem5')}</li>
                            </ul>
                        </div>
                    </div>
                </section>

                {/* Glossary */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Book className={styles.icon} size={24} />
                        <h2>{t('help.glossaryTitle')}</h2>
                    </div>
                    <div className={styles.glossaryGrid}>
                        <div className={styles.term}>
                            <dt>{t('help.termTelemetry')}</dt>
                            <dd>{t('help.descTelemetry')}</dd>
                        </div>
                        <div className={styles.term}>
                            <dt>{t('help.termDetectionEngine')}</dt>
                            <dd>{t('help.descDetectionEngine')}</dd>
                        </div>
                        <div className={styles.term}>
                            <dt>{t('help.termSLM')}</dt>
                            <dd>{t('help.descSLM')}</dd>
                        </div>
                        <div className={styles.term}>
                            <dt>{t('help.termHostSensor')}</dt>
                            <dd>{t('help.descHostSensor')}</dd>
                        </div>
                        <div className={styles.term}>
                            <dt>{t('help.termNetworkSensor')}</dt>
                            <dd>{t('help.descNetworkSensor')}</dd>
                        </div>
                    </div>
                </section>

                {/* Version Info */}
                <section className={styles.section}>
                    <div className={styles.sectionHeader}>
                        <Info className={styles.icon} size={24} />
                        <h2>{t('help.systemInfoTitle')}</h2>
                    </div>
                    <div className={styles.versionInfo}>
                        <div className={styles.versionRow}>
                            <span>{t('help.dashboardVersion')}</span>
                            <span className={styles.versionNumber}>v1.2.0</span>
                        </div>
                        <div className={styles.versionRow}>
                            <span>{t('help.detectionEngineLabel')}</span>
                            <span className={styles.versionNumber}>v2.4.1</span>
                        </div>
                        <div className={styles.versionRow}>
                            <span>{t('help.sensorProtocol')}</span>
                            <span className={styles.versionNumber}>v3.0</span>
                        </div>
                    </div>
                </section>

            </div>
        </div>
    );
}
