'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { subscriptionService } from '@/lib/api-services';
import { 
    CreditCard, Shield, Check, X, ShieldAlert, Cpu, 
    Database, Users, Calendar, Award, Percent, HardDrive, 
    Info
} from 'lucide-react';
import styles from './subscription.module.css';

export default function SubscriptionPage() {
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
                console.error("Failed to load subscription details:", err);
                setError('Failed to fetch subscription details.');
                setLoading(false);
            });
    }, [user]);

    if (loading) {
        return (
            <div className={styles.page}>
                <div className={styles.header}>
                    <h1 className={styles.title}>Loading Subscription...</h1>
                </div>
            </div>
        );
    }

    if (error || !clientData) {
        return (
            <div className={styles.page}>
                <div className={styles.header}>
                    <h1 className={styles.title}>Subscription & Billing</h1>
                    <div className={styles.alertError}>
                        <ShieldAlert size={16} /> {error || 'Subscription information could not be retrieved.'}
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
    const intervalLabel = clientData.subscriptionInterval === 'yr' ? 'Yearly' : clientData.subscriptionInterval === '6mo' ? '6 Months' : 'Monthly';
    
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
                <h1 className={styles.title}>Subscription & Billing</h1>
                <p className={styles.subtitle}>Review your organization's subscription tier, active limits, and SaaS features</p>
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
                                    {plan.name || 'Bespoke Custom Plan'}
                                </h2>
                                <p className={styles.subtitle}>
                                    Organization: <strong style={{ color: 'var(--text-primary)' }}>{clientData.name}</strong>
                                </p>
                            </div>
                        </div>

                        <div className={styles.badgeGroup}>
                            {hasOverrides && (
                                <span className={styles.badgeCustom} title="This organization is governed by direct bespoke contracts rather than plan defaults.">
                                    Custom Override Active
                                </span>
                            )}
                            <span className={clientData.isActive ? styles.badgeActive : styles.badgeSuspended}>
                                {clientData.isActive ? 'Active Plan' : 'Suspended'}
                            </span>
                        </div>
                    </div>
                </div>

                {/* 2. Real-Time Resource Quotas */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle}>
                        <HardDrive size={18} /> Hardware & User License Quotas
                    </h2>
                    
                    <div className={styles.quotaGrid}>
                        
                        {/* Device Limits Progress */}
                        <div className={styles.quotaCard}>
                            <div className={styles.quotaHeader}>
                                <span className={styles.quotaLabel}>
                                    <Cpu size={16} /> Protected Devices (Sensors)
                                </span>
                                <span className={styles.quotaValue}>
                                    {activeSensors} / {maxSensors} Units
                                </span>
                            </div>
                            <div className={styles.progressBar}>
                                <div className={styles.progressFill} style={{ width: `${sensorPercent}%` }}></div>
                            </div>
                            <p className={styles.quotaDesc}>
                                Represents physical or network endpoints running active collectors. Contact superadmin to request more nodes.
                            </p>
                        </div>

                        {/* Seats Limits Progress */}
                        <div className={styles.quotaCard}>
                            <div className={styles.quotaHeader}>
                                <span className={styles.quotaLabel}>
                                    <Users size={16} /> Registered User Seats
                                </span>
                                <span className={styles.quotaValue}>
                                    {activeUsers} / {maxUsers} Seats
                                </span>
                            </div>
                            <div className={styles.progressBar}>
                                <div className={styles.progressFill} style={{ width: `${userPercent}%` }}></div>
                            </div>
                            <p className={styles.quotaDesc}>
                                Active seat allocations allowed for managing dashboards and threat assessments.
                            </p>
                        </div>

                    </div>
                </div>

                {/* 3. Platform Software Capabilities */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle}>
                        <Shield size={18} /> Active Threat Prevention Capabilities
                    </h2>

                    <div className={styles.capabilityGrid}>
                        
                        <div className={styles.capabilityCard}>
                            <div className={`${styles.capabilityIcon} ${ruleEnabled ? styles.iconEnabled : styles.iconDisabled}`}>
                                {ruleEnabled ? <Check size={18} /> : <X size={18} />}
                            </div>
                            <div className={styles.capabilityText}>
                                <span className={styles.capabilityLabel}>Rules Signatures Engine</span>
                                <p className={styles.capabilityDesc}>Static security signature checks</p>
                            </div>
                        </div>

                        <div className={styles.capabilityCard}>
                            <div className={`${styles.capabilityIcon} ${mlEnabled ? styles.iconEnabled : styles.iconDisabled}`}>
                                {mlEnabled ? <Check size={18} /> : <X size={18} />}
                            </div>
                            <div className={styles.capabilityText}>
                                <span className={styles.capabilityLabel}>AI/ML Detection Engine</span>
                                <p className={styles.capabilityDesc}>Behavioral anomalies & heuristics</p>
                            </div>
                        </div>

                        <div className={styles.capabilityCard}>
                            <div className={`${styles.capabilityIcon} ${mlLatestAccess ? styles.iconEnabled : styles.iconDisabled}`}>
                                {mlLatestAccess ? <Check size={18} /> : <X size={18} />}
                            </div>
                            <div className={styles.capabilityText}>
                                <span className={styles.capabilityLabel}>Latest ML Models Access</span>
                                <p className={styles.capabilityDesc}>Real-time updates to pipeline intelligence</p>
                            </div>
                        </div>

                        <div className={styles.capabilityCard}>
                            <div className={`${styles.capabilityIcon} ${coldStorageEnabled ? styles.iconEnabled : styles.iconDisabled}`}>
                                {coldStorageEnabled ? <Check size={18} /> : <X size={18} />}
                            </div>
                            <div className={styles.capabilityText}>
                                <span className={styles.capabilityLabel}>Active Cold Storage</span>
                                <p className={styles.capabilityDesc}>Long-term archiving for log bounds</p>
                            </div>
                        </div>

                        <div className={styles.capabilityCard}>
                            <div className={`${styles.capabilityIcon} ${styles.iconNeutral}`}>
                                <Database size={18} />
                            </div>
                            <div className={styles.capabilityText}>
                                <span className={styles.capabilityLabel}>Log Retention Visibility</span>
                                <p className={styles.capabilityDesc}>Active search window: <strong>{logVisibilityPeriodDays} Days</strong></p>
                            </div>
                        </div>

                        <div className={styles.capabilityCard}>
                            <div className={`${styles.capabilityIcon} ${styles.iconNeutral}`}>
                                <Cpu size={18} />
                            </div>
                            <div className={styles.capabilityText}>
                                <span className={styles.capabilityLabel}>Max Agent Software</span>
                                <p className={styles.capabilityDesc}>Allowed Sensor build: <strong style={{ fontFamily: 'monospace' }}>{maxAgentVersion}</strong></p>
                            </div>
                        </div>

                    </div>
                </div>

                {/* 4. Active Billing Details & Pricing */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle}>
                        <CreditCard size={18} /> Plan Subscription Pricing & Add-ons Summary
                    </h2>

                    <div className={styles.billingGrid}>
                        
                        {/* Cost Line Items */}
                        <div className={styles.costItems}>
                            
                            <div className={`${styles.infoRow} ${styles.basePlan}`}>
                                <div className={styles.infoLabelRow}>
                                    <Calendar size={16} />
                                    <span>Base Plan Price ({plan.name || 'Custom'})</span>
                                </div>
                                <div className={styles.infoValueRow}>{basePrice} TND / month</div>
                            </div>

                            {clientData.discountAmount > 0 && (
                                <div className={`${styles.infoRow} ${styles.discountRow}`}>
                                    <div className={styles.infoLabelRow} style={{ color: '#10b981' }}>
                                        <Percent size={16} />
                                        <span>Base Plan Discount</span>
                                    </div>
                                    <div className={styles.infoValueRow} style={{ color: '#10b981' }}>
                                        -{clientData.discountAmount} {clientData.discountType === 'percentage' ? '%' : 'TND'}
                                    </div>
                                </div>
                            )}

                            {parsedAddons.length > 0 ? (
                                <div>
                                    <span className={styles.addonsSectionTitle}>
                                        Active Plan Add-ons Breakdown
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
                                                            {addon.key === 'cold-storage' ? 'Log Cold Storage' : 'Additional Sensors'}
                                                        </span>
                                                        <span className={styles.addonDesc}>
                                                            {qty} {addon.key === 'cold-storage' ? 'GB' : 'Devices'} * {price} TND / mo
                                                            {disc > 0 && ` (less ${disc}${discType === 'percentage' ? '%' : ' TND'} disc.)`}
                                                        </span>
                                                    </div>
                                                    <span className={styles.addonValue}>
                                                        +{addonFinal.toFixed(2)} TND
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : (
                                <p className={styles.noAddonsText}>
                                    No dynamic add-ons are attached to this organization.
                                </p>
                            )}

                        </div>

                        {/* Aggregate Live Totals Card */}
                        <div className={styles.totalsCard}>
                            <div className={styles.totalsHeader}>
                                <h3 className={styles.totalsTitle}>
                                    Total Bill Summary
                                </h3>
                                <p className={styles.totalsFrequency}>
                                    Active billing frequency: <strong>{intervalLabel}</strong>
                                </p>
                            </div>

                            <div className={styles.totalsBody}>
                                <span className={styles.totalsLabel}>
                                    Estimated Monthly Pricing
                                </span>
                                <span className={styles.totalsValue}>
                                    {totalBilling.toFixed(2)} <span className={styles.totalsValueSpan}>TND / mo</span>
                                </span>
                            </div>

                            <div className={styles.totalsFooter}>
                                <Info size={14} />
                                <span>Taxes and bespoke contractual arrangements are computed on invoice generation.</span>
                            </div>
                        </div>

                    </div>
                </div>

            </div>
        </div>
    );
}
