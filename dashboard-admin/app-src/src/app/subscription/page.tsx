'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { subscriptionService } from '@/lib/api-services';
import { 
    CreditCard, Shield, Check, X, ShieldAlert, Cpu, 
    Database, Users, Calendar, Award, Percent, HardDrive, 
    ArrowLeftRight, Info
} from 'lucide-react';
import styles from '../profile/profile.module.css';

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
                    <div className={styles.alertError} style={{ marginTop: '1rem' }}>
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
        <div className={styles.page} style={{ paddingBottom: '3rem' }}>
            <div className={styles.header}>
                <h1 className={styles.title}>Subscription & Billing</h1>
                <p className={styles.subtitle}>Review your organization's subscription tier, active limits, and SaaS features</p>
            </div>

            <div className={styles.content}>
                
                {/* 1. Subscription Header Summary */}
                <div className={styles.section} style={{ display: 'flex', flexWrap: 'wrap', gap: '2rem', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
                        <div style={{
                            background: 'var(--brand-teal-light, rgba(20, 184, 166, 0.1))',
                            border: '1px solid rgba(20, 184, 166, 0.2)',
                            borderRadius: 'var(--radius-lg)',
                            padding: '1rem',
                            color: 'var(--brand-teal, #14b8a6)'
                        }}>
                            <Award size={36} />
                        </div>
                        <div>
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 'var(--font-semibold)', color: 'var(--text-primary)' }}>
                                {plan.name || 'Bespoke Custom Plan'}
                            </h2>
                            <p className={styles.subtitle} style={{ marginTop: '0.125rem' }}>
                                Organization: <strong style={{ color: 'var(--text-primary)' }}>{clientData.name}</strong>
                            </p>
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: '1rem' }}>
                        {hasOverrides && (
                            <span style={{
                                fontSize: '11px',
                                fontWeight: 'var(--font-bold)',
                                background: 'rgba(245, 158, 11, 0.1)',
                                border: '1px solid rgba(245, 158, 11, 0.2)',
                                color: '#f59e0b',
                                padding: '0.4rem 0.8rem',
                                borderRadius: 'var(--radius-md)',
                                textTransform: 'uppercase',
                                trackingWider: '0.05em'
                            }} title="This organization is governed by direct bespoke contracts rather than plan defaults.">
                                Custom Override Active
                            </span>
                        )}
                        <span style={{
                            fontSize: '11px',
                            fontWeight: 'var(--font-bold)',
                            background: clientData.isActive ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                            border: clientData.isActive ? '1px solid rgba(34, 197, 94, 0.2)' : '1px solid rgba(239, 68, 68, 0.2)',
                            color: clientData.isActive ? '#22c55e' : '#ef4444',
                            padding: '0.4rem 0.8rem',
                            borderRadius: 'var(--radius-md)',
                            textTransform: 'uppercase',
                            trackingWider: '0.05em'
                        }}>
                            {clientData.isActive ? 'Active Plan' : 'Suspended'}
                        </span>
                    </div>
                </div>

                {/* 2. Real-Time Resource Quotas */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <HardDrive size={18} className="text-brand-teal" /> Hardware & User License Quotas
                    </h2>
                    
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr', md: '1fr 1fr', gap: '2rem', marginTop: '1rem' }}>
                        
                        {/* Device Limits Progress */}
                        <div style={{ background: 'var(--bg-tertiary)', padding: '1.25rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem', fontSize: '0.875rem' }}>
                                <span className={styles.infoLabel} style={{ fontWeight: 'var(--font-semibold)' }}>
                                    <Cpu size={16} /> Protected Devices (Sensors)
                                </span>
                                <span style={{ fontWeight: 'var(--font-bold)', color: 'var(--text-primary)' }}>
                                    {activeSensors} / {maxSensors} Units
                                </span>
                            </div>
                            <div style={{ width: '100%', height: '8px', background: 'var(--border-subtle)', borderRadius: '4px', overflow: 'hidden' }}>
                                <div style={{ width: `${sensorPercent}%`, height: '100%', background: 'linear-gradient(to right, #0d9488, #14b8a6)', borderRadius: '4px' }}></div>
                            </div>
                            <p style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '0.5rem' }}>
                                Represents physical or network endpoints running active collectors. Contact superadmin to request more nodes.
                            </p>
                        </div>

                        {/* Seats Limits Progress */}
                        <div style={{ background: 'var(--bg-tertiary)', padding: '1.25rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem', fontSize: '0.875rem' }}>
                                <span className={styles.infoLabel} style={{ fontWeight: 'var(--font-semibold)' }}>
                                    <Users size={16} /> Registered User Seats
                                </span>
                                <span style={{ fontWeight: 'var(--font-bold)', color: 'var(--text-primary)' }}>
                                    {activeUsers} / {maxUsers} Seats
                                </span>
                            </div>
                            <div style={{ width: '100%', height: '8px', background: 'var(--border-subtle)', borderRadius: '4px', overflow: 'hidden' }}>
                                <div style={{ width: `${userPercent}%`, height: '100%', background: 'linear-gradient(to right, #0d9488, #14b8a6)', borderRadius: '4px' }}></div>
                            </div>
                            <p style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '0.5rem' }}>
                                Active seat allocations allowed for managing dashboards and threat assessments.
                            </p>
                        </div>

                    </div>
                </div>

                {/* 3. Platform Software Capabilities */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Shield size={18} /> Active Threat Prevention Capabilities
                    </h2>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginTop: '1rem' }}>
                        
                        <div style={{ background: 'var(--bg-tertiary)', padding: '1rem', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                            <div style={{ padding: '0.5rem', borderRadius: '50%', background: ruleEnabled ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)', color: ruleEnabled ? '#22c55e' : '#ef4444' }}>
                                {ruleEnabled ? <Check size={18} /> : <X size={18} />}
                            </div>
                            <div>
                                <span style={{ fontSize: '0.875rem', fontWeight: 'var(--font-semibold)', color: 'var(--text-primary)', block: 'true' }}>Rules Signatures Engine</span>
                                <p style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Static security signature checks</p>
                            </div>
                        </div>

                        <div style={{ background: 'var(--bg-tertiary)', padding: '1rem', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                            <div style={{ padding: '0.5rem', borderRadius: '50%', background: mlEnabled ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)', color: mlEnabled ? '#22c55e' : '#ef4444' }}>
                                {mlEnabled ? <Check size={18} /> : <X size={18} />}
                            </div>
                            <div>
                                <span style={{ fontSize: '0.875rem', fontWeight: 'var(--font-semibold)', color: 'var(--text-primary)', block: 'true' }}>AI/ML Detection Engine</span>
                                <p style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Behavioral anomalies & heuristics</p>
                            </div>
                        </div>

                        <div style={{ background: 'var(--bg-tertiary)', padding: '1rem', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                            <div style={{ padding: '0.5rem', borderRadius: '50%', background: mlLatestAccess ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)', color: mlLatestAccess ? '#22c55e' : '#ef4444' }}>
                                {mlLatestAccess ? <Check size={18} /> : <X size={18} />}
                            </div>
                            <div>
                                <span style={{ fontSize: '0.875rem', fontWeight: 'var(--font-semibold)', color: 'var(--text-primary)', block: 'true' }}>Latest ML Models Access</span>
                                <p style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Real-time updates to pipeline intelligence</p>
                            </div>
                        </div>

                        <div style={{ background: 'var(--bg-tertiary)', padding: '1rem', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                            <div style={{ padding: '0.5rem', borderRadius: '50%', background: coldStorageEnabled ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)', color: coldStorageEnabled ? '#22c55e' : '#ef4444' }}>
                                {coldStorageEnabled ? <Check size={18} /> : <X size={18} />}
                            </div>
                            <div>
                                <span style={{ fontSize: '0.875rem', fontWeight: 'var(--font-semibold)', color: 'var(--text-primary)', block: 'true' }}>Active Cold Storage</span>
                                <p style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Long-term archiving for log bounds</p>
                            </div>
                        </div>

                        <div style={{ background: 'var(--bg-tertiary)', padding: '1rem', borderRadius: 'var(--radius-md)', display: 'flex', gap: '1rem', alignItems: 'center' }}>
                            <div style={{ padding: '0.5rem', borderRadius: '50%', background: 'rgba(20, 184, 166, 0.1)', color: 'var(--brand-teal, #14b8a6)' }}>
                                <Database size={18} />
                            </div>
                            <div>
                                <span style={{ fontSize: '0.875rem', fontWeight: 'var(--font-semibold)', color: 'var(--text-primary)', block: 'true' }}>Log Retention Visibility</span>
                                <p style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Active search window: <strong>{logVisibilityPeriodDays} Days</strong></p>
                            </div>
                        </div>

                        <div style={{ background: 'var(--bg-tertiary)', padding: '1rem', borderRadius: 'var(--radius-md)', display: 'flex', gap: '1rem', alignItems: 'center' }}>
                            <div style={{ padding: '0.5rem', borderRadius: '50%', background: 'rgba(20, 184, 166, 0.1)', color: 'var(--brand-teal, #14b8a6)' }}>
                                <Cpu size={18} />
                            </div>
                            <div>
                                <span style={{ fontSize: '0.875rem', fontWeight: 'var(--font-semibold)', color: 'var(--text-primary)', block: 'true' }}>Max Agent Software</span>
                                <p style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Allowed Sensor build: <strong style={{ fontFamily: 'monospace' }}>{maxAgentVersion}</strong></p>
                            </div>
                        </div>

                    </div>
                </div>

                {/* 4. Active Billing Details & Pricing */}
                <div className={styles.section}>
                    <h2 className={styles.sectionTitle} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <CreditCard size={18} /> Plan Subscription Pricing & Add-ons Summary
                    </h2>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr', lg: '1.25fr 0.75fr', gap: '2rem', marginTop: '1rem' }}>
                        
                        {/* Cost Line Items */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                            
                            <div className={styles.infoRow} style={{ background: 'rgba(20, 184, 166, 0.03)', border: '1px dashed rgba(20, 184, 166, 0.15)' }}>
                                <div className={styles.infoLabel}>
                                    <Calendar size={16} />
                                    <span>Base Plan Price ({plan.name || 'Custom'})</span>
                                </div>
                                <div className={styles.infoValue}>{basePrice} TND / month</div>
                            </div>

                            {clientData.discountAmount > 0 && (
                                <div className={styles.infoRow} style={{ background: 'rgba(34, 197, 94, 0.05)', border: '1px solid rgba(34, 197, 94, 0.1)' }}>
                                    <div className={styles.infoLabel} style={{ color: '#22c55e' }}>
                                        <Percent size={16} />
                                        <span>Base Plan Discount</span>
                                    </div>
                                    <div className={styles.infoValue} style={{ color: '#22c55e', fontWeight: 'var(--font-bold)' }}>
                                        -{clientData.discountAmount} {clientData.discountType === 'percentage' ? '%' : 'TND'}
                                    </div>
                                </div>
                            )}

                            {parsedAddons.length > 0 ? (
                                <div style={{ marginTop: '0.5rem' }}>
                                    <span style={{ fontSize: '10px', fontWeight: 'var(--font-bold)', color: 'var(--text-secondary)', textTransform: 'uppercase', trackingWider: '0.05em', display: 'block', marginBottom: '0.5rem' }}>
                                        Active Plan Add-ons Breakdown
                                    </span>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingLeft: '0.5rem' }}>
                                        {parsedAddons.map((addon: any, idx: number) => {
                                            const qty = addon.quantity ?? 1;
                                            const price = addon.priceOverride !== undefined ? addon.priceOverride : (addon.key === 'cold-storage' ? 5 : 15);
                                            const disc = addon.discountAmount ?? 0;
                                            const discType = addon.discountType ?? 'fixed';
                                            const addonBase = qty * price;
                                            const addonFinal = discType === 'percentage' ? addonBase * (1 - disc/100) : Math.max(0, addonBase - disc);

                                            return (
                                                <div key={idx} className={styles.infoRow} style={{ background: 'var(--bg-tertiary)', padding: '0.75rem 1rem' }}>
                                                    <div>
                                                        <span style={{ fontSize: '0.875rem', fontWeight: 'var(--font-semibold)', color: 'var(--text-primary)', display: 'block' }}>
                                                            {addon.key === 'cold-storage' ? 'Log Cold Storage' : 'Additional Sensors'}
                                                        </span>
                                                        <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>
                                                            {qty} {addon.key === 'cold-storage' ? 'GB' : 'Devices'} * {price} TND / mo
                                                            {disc > 0 && ` (less ${disc}${discType === 'percentage' ? '%' : ' TND'} disc.)`}
                                                        </span>
                                                    </div>
                                                    <span style={{ fontSize: '0.875rem', fontWeight: 'var(--font-semibold)', color: 'var(--text-primary)' }}>
                                                        +{addonFinal.toFixed(2)} TND
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : (
                                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', italic: 'true', marginTop: '0.5rem' }}>
                                    No dynamic add-ons are attached to this organization.
                                </p>
                            )}

                        </div>

                        {/* Aggregate Live Totals Card */}
                        <div style={{ 
                            background: 'linear-gradient(135deg, rgba(20, 184, 166, 0.05) 0%, rgba(13, 148, 136, 0.05) 100%)', 
                            border: '1px solid rgba(20, 184, 166, 0.15)', 
                            borderRadius: 'var(--radius-lg)', 
                            padding: '1.5rem', 
                            display: 'flex', 
                            flexDirection: 'column', 
                            justifyContent: 'space-between'
                        }}>
                            <div>
                                <h3 style={{ fontSize: '11px', fontWeight: 'var(--font-bold)', color: 'var(--text-secondary)', textTransform: 'uppercase', trackingWider: '0.05em' }}>
                                    Total Bill Summary
                                </h3>
                                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                                    Active billing frequency: <strong>{intervalLabel}</strong>
                                </p>
                            </div>

                            <div style={{ marginTop: '2rem' }}>
                                <span style={{ fontSize: '10px', color: 'var(--text-secondary)', fontWeight: 'var(--font-bold)', textTransform: 'uppercase', display: 'block' }}>
                                    Estimated Monthly Pricing
                                </span>
                                <span style={{ fontSize: '2.25rem', fontWeight: 'var(--font-extrabold)', color: 'var(--brand-teal, #14b8a6)', display: 'block', lineHeight: '1' }}>
                                    {totalBilling.toFixed(2)} <span style={{ fontSize: '0.875rem', fontWeight: 'var(--font-semibold)', color: 'var(--text-secondary)' }}>TND / mo</span>
                                </span>
                            </div>

                            <div style={{ borderTop: '1px solid rgba(20, 184, 166, 0.1)', paddingTop: '1rem', marginTop: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '11px', color: 'var(--text-secondary)' }}>
                                <Info size={14} style={{ color: 'var(--brand-teal, #14b8a6)' }} />
                                <span>Taxes and bespoke contractual arrangements are computed on invoice generation.</span>
                            </div>
                        </div>

                    </div>
                </div>

            </div>
        </div>
    );
}
