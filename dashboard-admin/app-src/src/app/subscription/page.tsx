'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { subscriptionService } from '@/lib/api-services';
import { 
    CreditCard, Shield, Check, X, ShieldAlert, Cpu, 
    Database, Users, Calendar, Award, Percent, HardDrive, 
    Info
} from 'lucide-react';
import { useTranslation } from '@/i18n/provider';
import styles from './subscription.module.css';

export default function SubscriptionPage() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const [clientData, setClientData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!user?.clientId) return;

        subscriptionService.getClientSubscription(user.clientId)
            .then(data => {
                setClientData(data);
                setLoading(false);
            })
            .catch(err => {
                console.error(t('subscription.loadError'), err);
                setError(t('subscription.fetchError'));
                setLoading(false);
            });
    }, [user]);

    if (loading) {
        return (
            <div className={styles.page}>
                <div className={styles.header}>
                    <h1 className={styles.title}>{t('subscription.loading')}</h1>
                </div>
            </div>
        );
    }

    if (error || !clientData) {
        return (
            <div className={styles.page}>
                <div className={styles.header}>
                    <h1 className={styles.title}>{t('subscription.title')}</h1>
                    <div className={styles.alertError}>
                        <ShieldAlert size={16} /> {error || t('subscription.retrieveError')}
                    </div>
                </div>
            </div>
        );
    }

    // Resolve plan vs bespoke overrides
    const plan = clientData.pricingPlan || {};
    const overrides = clientData.customPlanOverrides || {};
    const hasOverrides = !!clientData.customPlanOverrides && Object.keys(clientData.customPlanOverrides).length > 0;

    const maxSensors = overrides.maxSensors ?? clientData.maxSensors ?? plan.sensors ?? 10;
    const maxUsers = overrides.maxUsers ?? clientData.maxUsers ?? plan.users ?? 5;
    
    const mlEnabled = overrides.mlEnabled ?? plan.ml ?? false;
    const ruleEnabled = overrides.ruleEnabled ?? plan.rules ?? true;
    const logVisibilityPeriodDays = overrides.logVisibilityPeriodDays ?? plan.logVisibilityPeriodDays ?? 30;
    const coldStorageEnabled = overrides.coldStorageEnabled ?? plan.coldStorageEnabled ?? false;
    const mlLatestAccess = overrides.mlLatestAccess ?? plan.mlLatestAccess ?? false;
    const maxAgentVersion = overrides.maxAgentVersion ?? plan.maxAgentVersion ?? 'latest';

    // Calculate dynamic pricing totals
    const basePrice = plan.price || 0;
    const intervalLabel = clientData.subscriptionInterval === 'yr' 
        ? t('subscription.intervalYearly') 
        : clientData.subscriptionInterval === '6mo' 
            ? t('subscription.interval6Months') 
            : t('subscription.intervalMonthly');
    
    let addonsTotal = 0;
    const parsedAddons = clientData.addOns || [];

    for (const addon of parsedAddons) {
        const qty = addon.quantity ?? 1;
        const price = addon.priceOverride !== undefined ? addon.priceOverride : (addon.key === 'cold-storage' ? 5 : 15);
        const addonDiscount = addon.discountAmount ?? 0;
        const addonDiscountType = addon.discountType ?? 'fixed';

        let cost = qty * price;
        if (addonDiscountType === 'percentage') {
            cost = cost * (1 - addonDiscount / 100);
        } else {
            cost = Math.max(0, cost - addonDiscount);
        }
        addonsTotal += cost;
    }

    let finalBasePrice = basePrice;
    if (clientData.discountType === 'percentage') {
        finalBasePrice = basePrice * (1 - (clientData.discountAmount || 0) / 100);
    } else {
        finalBasePrice = Math.max(0, basePrice - (clientData.discountAmount || 0));
    }

    const totalBilling = finalBasePrice + addonsTotal;

    // Active counts
    const activeSensors = clientData.sensors?.length || 0;
    const activeUsers = clientData.users?.length || 0;

    const sensorPercent = Math.min(100, (activeSensors / maxSensors) * 100);
    const userPercent = Math.min(100, (activeUsers / maxUsers) * 100);

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <h1 className={styles.title}>{t('subscription.title')}</h1>
                <p className={styles.subtitle}>{t('subscription.subtitle')}</p>
            </div>

            <div className={styles.content}>
                
                {/* 1. Subscription Header Summary */}
                <div className={styles.section}>
                    <div className={styles.planHeader}>
                        <div className={styles.planInfoBlock}>
                            <div className={styles.planIconWrapper}>
                                <Award size={36} />
                            </div>
                            <div>
                                <h2 className={styles.planName}>
                                    {plan.name || t('subscription.bespokePlan')}
                                </h2>
                                <p className={styles.subtitle}>
                                    {t('subscription.organization')} <strong style={{ color: 'var(--text-primary)' }}>{clientData.name}</strong>
                                </p>
                            </div>
                        </div>

                        <div className={styles.badgeGroup}>
                            {hasOverrides && (
                                <span className={styles.badgeCustom} title={t('subscription.customOverrideTitle')}>
                                    {t('subscription.customOverrideActive')}
                                </span>
                            )}
                            <span className={clientData.isActive ? styles.badgeActive : styles.badgeSuspended}>
                                {clientData.isActive ? t('subscription.activePlan') : t('subscription.suspended')}
                            </span>
                        </div>
                    </div>
                </div>

                {/* 2. Real-Time Resource Quotas */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle}>
                        <HardDrive size={18} /> {t('subscription.quotasTitle')}
                    </h2>
                    
                    <div className={styles.quotaGrid}>
                        
                        {/* Device Limits Progress */}
                        <div className={styles.quotaCard}>
                            <div className={styles.quotaHeader}>
                                <span className={styles.quotaLabel}>
                                    <Cpu size={16} /> {t('subscription.protectedDevices')}
                                </span>
                                <span className={styles.quotaValue}>
                                    {t('subscription.quotaUnits', { active: activeSensors, max: maxSensors })}
                                </span>
                            </div>
                            <div className={styles.progressBar}>
                                <div className={styles.progressFill} style={{ width: `${sensorPercent}%` }}></div>
                            </div>
                            <p className={styles.quotaDesc}>
                                {t('subscription.quotaDescSensors')}
                            </p>
                        </div>

                        {/* Seats Limits Progress */}
                        <div className={styles.quotaCard}>
                            <div className={styles.quotaHeader}>
                                <span className={styles.quotaLabel}>
                                    <Users size={16} /> {t('subscription.registeredSeats')}
                                </span>
                                <span className={styles.quotaValue}>
                                    {t('subscription.quotaSeats', { active: activeUsers, max: maxUsers })}
                                </span>
                            </div>
                            <div className={styles.progressBar}>
                                <div className={styles.progressFill} style={{ width: `${userPercent}%` }}></div>
                            </div>
                            <p className={styles.quotaDesc}>
                                {t('subscription.quotaDescSeats')}
                            </p>
                        </div>

                    </div>
                </div>

                {/* 3. Platform Software Capabilities */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle}>
                        <Shield size={18} /> {t('subscription.capabilitiesTitle')}
                    </h2>

                    <div className={styles.capabilityGrid}>
                        
                        <div className={styles.capabilityCard}>
                            <div className={`${styles.capabilityIcon} ${ruleEnabled ? styles.iconEnabled : styles.iconDisabled}`}>
                                {ruleEnabled ? <Check size={18} /> : <X size={18} />}
                            </div>
                            <div className={styles.capabilityText}>
                                <span className={styles.capabilityLabel}>{t('subscription.rulesEngineLabel')}</span>
                                <p className={styles.capabilityDesc}>{t('subscription.rulesEngineDesc')}</p>
                            </div>
                        </div>

                        <div className={styles.capabilityCard}>
                            <div className={`${styles.capabilityIcon} ${mlEnabled ? styles.iconEnabled : styles.iconDisabled}`}>
                                {mlEnabled ? <Check size={18} /> : <X size={18} />}
                            </div>
                            <div className={styles.capabilityText}>
                                <span className={styles.capabilityLabel}>{t('subscription.mlEngineLabel')}</span>
                                <p className={styles.capabilityDesc}>{t('subscription.mlEngineDesc')}</p>
                            </div>
                        </div>

                        <div className={styles.capabilityCard}>
                            <div className={`${styles.capabilityIcon} ${mlLatestAccess ? styles.iconEnabled : styles.iconDisabled}`}>
                                {mlLatestAccess ? <Check size={18} /> : <X size={18} />}
                            </div>
                            <div className={styles.capabilityText}>
                                <span className={styles.capabilityLabel}>{t('subscription.mlLatestAccessLabel')}</span>
                                <p className={styles.capabilityDesc}>{t('subscription.mlLatestAccessDesc')}</p>
                            </div>
                        </div>

                        <div className={styles.capabilityCard}>
                            <div className={`${styles.capabilityIcon} ${coldStorageEnabled ? styles.iconEnabled : styles.iconDisabled}`}>
                                {coldStorageEnabled ? <Check size={18} /> : <X size={18} />}
                            </div>
                            <div className={styles.capabilityText}>
                                <span className={styles.capabilityLabel}>{t('subscription.coldStorageLabel')}</span>
                                <p className={styles.capabilityDesc}>{t('subscription.coldStorageDesc')}</p>
                            </div>
                        </div>

                        <div className={styles.capabilityCard}>
                            <div className={`${styles.capabilityIcon} ${styles.iconNeutral}`}>
                                <Database size={18} />
                            </div>
                            <div className={styles.capabilityText}>
                                <span className={styles.capabilityLabel}>{t('subscription.logRetentionLabel')}</span>
                                <p className={styles.capabilityDesc}>
                                    {t('subscription.activeSearchWindow')} <strong>{t('subscription.daysCount', { count: logVisibilityPeriodDays })}</strong>
                                </p>
                            </div>
                        </div>

                        <div className={styles.capabilityCard}>
                            <div className={`${styles.capabilityIcon} ${styles.iconNeutral}`}>
                                <Cpu size={18} />
                            </div>
                            <div className={styles.capabilityText}>
                                <span className={styles.capabilityLabel}>{t('subscription.maxAgentSoftware')}</span>
                                <p className={styles.capabilityDesc}>
                                    {t('subscription.allowedSensorBuild')} <strong style={{ fontFamily: 'monospace' }}>{maxAgentVersion}</strong>
                                </p>
                            </div>
                        </div>

                    </div>
                </div>

                {/* 4. Active Billing Details & Pricing */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle}>
                        <CreditCard size={18} /> {t('subscription.billingTitle')}
                    </h2>

                    <div className={styles.billingGrid}>
                        
                        {/* Cost Line Items */}
                        <div className={styles.costItems}>
                            
                            <div className={`${styles.infoRow} ${styles.basePlan}`}>
                                <div className={styles.infoLabelRow}>
                                    <Calendar size={16} />
                                    <span>{t('subscription.basePlanPriceLabel', { name: plan.name || t('subscription.customPlanName') })}</span>
                                </div>
                                <div className={styles.infoValueRow}>{t('subscription.basePriceTnd', { basePrice })}</div>
                            </div>

                            {clientData.discountAmount > 0 && (
                                <div className={`${styles.infoRow} ${styles.discountRow}`}>
                                    <div className={styles.infoLabelRow} style={{ color: '#10b981' }}>
                                        <Percent size={16} />
                                        <span>{t('subscription.basePlanDiscount')}</span>
                                    </div>
                                    <div className={styles.infoValueRow} style={{ color: '#10b981' }}>
                                        -{clientData.discountAmount} {clientData.discountType === 'percentage' ? '%' : 'TND'}
                                    </div>
                                </div>
                            )}

                            {parsedAddons.length > 0 ? (
                                <div>
                                    <span className={styles.addonsSectionTitle}>
                                        {t('subscription.addonsSectionTitle')}
                                    </span>
                                    <div className={styles.addonsList}>
                                        {parsedAddons.map((addon: any, idx: number) => {
                                            const qty = addon.quantity ?? 1;
                                            const price = addon.priceOverride !== undefined ? addon.priceOverride : (addon.key === 'cold-storage' ? 5 : 15);
                                            const disc = addon.discountAmount ?? 0;
                                            const discType = addon.discountType ?? 'fixed';
                                            const addonBase = qty * price;
                                            const addonFinal = discType === 'percentage' ? addonBase * (1 - disc/100) : Math.max(0, addonBase - disc);

                                            return (
                                                <div key={idx} className={styles.addonCard}>
                                                    <div>
                                                        <span className={styles.addonTitle}>
                                                            {addon.key === 'cold-storage' ? t('subscription.coldStorage') : t('subscription.additionalSensors')}
                                                        </span>
                                                        <span className={styles.addonDesc}>
                                                            {qty} {addon.key === 'cold-storage' ? t('subscription.unitGb') : t('subscription.unitDevices')} * {price} {t('subscription.tndPerMonth')}
                                                            {disc > 0 && ` (${t('subscription.lessDiscount')} ${disc}${discType === 'percentage' ? '%' : ' TND'} ${t('subscription.discountAbbrev')})`}
                                                        </span>
                                                    </div>
                                                    <span className={styles.addonValue}>
                                                        {t('subscription.addonPriceFormat', { price: addonFinal.toFixed(2) })}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : (
                                <p className={styles.noAddonsText}>
                                    {t('subscription.noAddonsText')}
                                </p>
                            )}

                        </div>

                        {/* Aggregate Live Totals Card */}
                        <div className={styles.totalsCard}>
                            <div className={styles.totalsHeader}>
                                <h3 className={styles.totalsTitle}>
                                    {t('subscription.totalsTitle')}
                                </h3>
                                <p className={styles.totalsFrequency}>
                                    {t('subscription.activeBillingFrequency')} <strong>{intervalLabel}</strong>
                                </p>
                            </div>

                            <div className={styles.totalsBody}>
                                <span className={styles.totalsLabel}>
                                    {t('subscription.totalsLabel')}
                                </span>
                                <span className={styles.totalsValue}>
                                    {totalBilling.toFixed(2)} <span className={styles.totalsValueSpan}>{t('subscription.tndPerMonth')}</span>
                                </span>
                            </div>

                            <div className={styles.totalsFooter}>
                                <Info size={14} />
                                <span>{t('subscription.totalsFooter')}</span>
                            </div>
                        </div>

                    </div>
                </div>

            </div>
        </div>
    );
}
