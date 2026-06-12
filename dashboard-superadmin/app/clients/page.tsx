'use client';

import { useState, useEffect, useCallback } from 'react';
import {
    Building2, Plus, Search, RefreshCw, CheckCircle, XCircle,
    Users, Cpu, AlertCircle, Settings, ShieldAlert, ChevronRight,
    Settings2, CreditCard, FileText, ArrowRight, ShieldCheck, Activity,
    Power, Trash2, Mail, Phone, Globe, SlidersHorizontal
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { clientsService, financeService } from '@/lib/api-services';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Client {
    id: string;
    name: string;
    slug: string;
    isActive: boolean;
    contactEmail: string | null;
    contactPhone: string | null;
    address: string | null;
    subscriptionPlan: string;
    subscriptionInterval: string;
    subscriptionStatus: string;
    maxUsers: number;
    maxSensors: number;
    apiKey: string | null;
    createdAt: string;
    users?: { id: number }[];
    sensors?: { id: number; status: string }[];
    pricingPlanId: number | null;
    customPlanOverrides: any | null;
    discountAmount?: number;
    discountType?: string;
    addOns?: any[] | null;
    expiresAt?: string | null;
    gracePeriodEndsAt?: string | null;
    suspendedAt?: string | null;
    cancelledAt?: string | null;
    suspensionReason?: string | null;
    dunningEmailsSent?: number;
}

interface ClientFormData {
    name: string;
    slug: string;
    contactEmail: string;
    contactPhone: string;
    address: string;
    subscriptionInterval: string;
    maxUsers: number;
    maxSensors: number;
    pricingPlanId: string;
    customPlanOverrides: any;
    discountAmount: number;
    discountType: string;
    addOns: any[];
}

const EMPTY_FORM: ClientFormData = {
    name: '', slug: '', contactEmail: '', contactPhone: '',
    address: '', subscriptionInterval: 'mo',
    maxUsers: 5, maxSensors: 10, pricingPlanId: '', customPlanOverrides: null,
    discountAmount: 0, discountType: 'fixed', addOns: []
};

function slugify(name: string) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

// ─── Shared UI Components ────────────────────────────────────────────────────

function Badge({ children, variant = 'default' }: { children: React.ReactNode, variant?: 'default' | 'success' | 'danger' | 'warning' }) {
    const variants = {
        default: 'bg-bg-tertiary text-text-secondary border-border-medium',
        success: 'bg-status-success/10 text-status-success border-status-success/20',
        danger: 'bg-status-critical/10 text-status-critical border-status-critical/20',
        warning: 'bg-status-warning/10 text-status-warning border-status-warning/20',
    };
    return (
        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border flex items-center gap-1 w-fit uppercase tracking-wider ${variants[variant]}`}>
            {children}
        </span>
    );
}

const renderStatusBadge = (status: string, isActive: boolean) => {
    const s = status?.toLowerCase() || (isActive ? 'active' : 'suspended');
    if (s === 'active') return <Badge variant="success">Active</Badge>;
    if (s === 'grace_period') return <Badge variant="warning">Grace Period</Badge>;
    if (s === 'suspended') return <Badge variant="danger">Suspended</Badge>;
    if (s === 'cancelled') return <Badge variant="default">Cancelled</Badge>;
    return <Badge>{s}</Badge>;
};

// ─── Client Modal (Redesigned Compact Modal) ──────────────────────────────────

function ClientModal({ client, onClose, onRefresh }: { client: Client | null, onClose: () => void, onRefresh: () => Promise<void> }) {
    // 4 tabs: general info, quotas & billing, active addons, and danger zone (edit only)
    const isNew = !client || client.id === 'new';
    const [activeTab, setActiveTab] = useState<'general' | 'billing' | 'addons' | 'danger'>('general');
    const [form, setForm] = useState<ClientFormData>(EMPTY_FORM);
    const [plans, setPlans] = useState<any[]>([]);
    const [addons, setAddons] = useState<any[]>([]);
    const [useCustomOverrides, setUseCustomOverrides] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [actionLoading, setActionLoading] = useState('');
    const [suspendReason, setSuspendReason] = useState<'cancelled' | 'payment_failed' | 'manual'>('manual');

    useEffect(() => {
        financeService.getPlans().then(setPlans).catch(err => console.error("Failed to load plans:", err));
        financeService.getAddons().then(setAddons).catch(err => console.error("Failed to load addons:", err));
    }, []);

    useEffect(() => {
        if (client && client.id !== 'new') {
            setForm({
                name: client.name,
                slug: client.slug,
                contactEmail: client.contactEmail || '',
                contactPhone: client.contactPhone || '',
                address: client.address || '', 
                subscriptionInterval: client.subscriptionInterval || 'mo',
                maxUsers: client.maxUsers,
                maxSensors: client.maxSensors,
                pricingPlanId: client.pricingPlanId ? String(client.pricingPlanId) : '',
                customPlanOverrides: client.customPlanOverrides || null,
                discountAmount: client.discountAmount || 0,
                discountType: client.discountType || 'fixed',
                addOns: client.addOns || [],
            });
            setUseCustomOverrides(!!client.customPlanOverrides && Object.keys(client.customPlanOverrides).length > 0);
            setActiveTab('general');
            setError('');
        } else {
            setForm({
                ...EMPTY_FORM,
                subscriptionInterval: 'mo',
                pricingPlanId: '',
                customPlanOverrides: null,
                discountAmount: 0,
                discountType: 'fixed',
                addOns: [],
            });
            setUseCustomOverrides(false);
            setActiveTab('general');
            setError('');
        }
    }, [client]);

    if (!client) return null;

    const set = (field: keyof ClientFormData, value: any) => setForm(prev => ({ ...prev, [field]: value }));
    const handleNameChange = (v: string) => setForm(prev => ({ ...prev, name: v, slug: slugify(v) }));

    // Live billing calculations
    const matchedPlan = plans.find(p => String(p.id) === form.pricingPlanId);
    const basePrice = matchedPlan ? matchedPlan.price : 0;
    const interval = matchedPlan ? matchedPlan.interval : 'mo';

    let addonsTotal = 0;
    const addonBreakdown: { name: string; cost: number }[] = [];

    for (const activeAddon of form.addOns) {
        const currentKey = typeof activeAddon === 'string' ? activeAddon : activeAddon.key;
        const globalAddon = addons.find(a => a.key === currentKey);
        if (!globalAddon) continue;

        const qty = typeof activeAddon === 'object' ? (activeAddon.quantity ?? 1) : 1;
        const price = typeof activeAddon === 'object' && activeAddon.priceOverride !== undefined 
            ? activeAddon.priceOverride 
            : globalAddon.price;
        
        const discount = typeof activeAddon === 'object' ? (activeAddon.discountAmount ?? 0) : 0;
        const discountType = typeof activeAddon === 'object' ? (activeAddon.discountType ?? 'fixed') : 'fixed';

        let cost = qty * price;
        if (discountType === 'percentage') {
            cost = cost * (1 - discount / 100);
        } else {
            cost = Math.max(0, cost - discount);
        }

        addonsTotal += cost;
        addonBreakdown.push({ name: globalAddon.name, cost });
    }

    let finalBasePrice = basePrice;
    if (form.discountType === 'percentage') {
        finalBasePrice = basePrice * (1 - form.discountAmount / 100);
    } else {
        finalBasePrice = Math.max(0, basePrice - form.discountAmount);
    }

    const monthlyTotal = finalBasePrice + addonsTotal;

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true); setError('');
        
        const matched = plans.find(p => String(p.id) === form.pricingPlanId);
        const subPlan = matched ? matched.name.toLowerCase() : 'starter';

        const submission = {
            ...form,
            subscriptionPlan: subPlan,
            pricingPlanId: form.pricingPlanId ? parseInt(form.pricingPlanId) : null,
            customPlanOverrides: useCustomOverrides ? (form.customPlanOverrides || {}) : null,
        };

        const cleanedSubmission = Object.fromEntries(
            Object.entries(submission).map(([k, v]) => [k, v === '' ? undefined : v])
        );

        try {
            if (isNew) {
                await clientsService.create(cleanedSubmission as any);
            } else {
                await clientsService.update(client.id, cleanedSubmission as any);
            }
            await onRefresh();
            onClose();
        } catch (err: any) {
            setError(err?.response?.data?.message || 'Failed to save workspace configuration.');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async () => {
        if (!confirm(`Are you sure you want to permanently delete ${client.name}?`)) return;
        setActionLoading('delete');
        try {
            await clientsService.delete(client.id);
            await onRefresh();
            onClose();
        } catch (err: any) {
            setError('Failed to delete workspace.');
            setActionLoading('');
        }
    };
    
    const handleToggleStatus = async () => {
        setActionLoading('toggle');
        try {
            client.isActive 
                ? await clientsService.deactivate(client.id, suspendReason) 
                : await clientsService.activate(client.id);
            await onRefresh();
            onClose();
        } catch (err: any) {
            setError('Failed to toggle active status.');
            setActionLoading('');
        }
    };

    const tabs = [
        { id: 'general', label: 'General', icon: Building2 },
        { id: 'billing', label: 'Billing & Limits', icon: CreditCard },
        { id: 'addons', label: 'Add-ons', icon: Plus },
        ...(!isNew ? [{ id: 'danger', label: 'Danger Zone', icon: ShieldAlert }] : [])
    ];

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={onClose} />
            
            <motion.div 
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="relative w-full max-w-[540px] bg-bg-secondary border border-border-primary/50 rounded-2xl z-50 flex flex-col shadow-2xl overflow-hidden max-h-[82vh]"
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-border-primary/30 bg-bg-primary flex items-center justify-between shrink-0">
                    <div>
                        <h2 className="text-base font-bold text-brand-teal uppercase tracking-wider font-data">
                            {isNew ? 'New Workspace Setup' : 'Workspace Configuration'}
                        </h2>
                        {!isNew && (
                            <p className="text-[10px] text-text-tertiary mt-0.5 font-mono truncate max-w-[360px]">{client.name} ({client.slug})</p>
                        )}
                    </div>
                    <button onClick={onClose} className="p-1.5 hover:bg-bg-hover text-text-tertiary hover:text-text-primary rounded-lg transition-colors cursor-pointer text-xs">✕</button>
                </div>

                {/* Tab select bar */}
                <div className="px-5 bg-bg-primary border-b border-border-primary/20 flex gap-4 shrink-0">
                    {tabs.map(t => {
                        const active = activeTab === t.id;
                        return (
                            <button
                                key={t.id}
                                onClick={() => setActiveTab(t.id as any)}
                                className={`flex items-center gap-1.5 py-3 text-xs font-semibold relative cursor-pointer transition-colors ${active ? 'text-brand-teal' : 'text-text-tertiary hover:text-text-secondary'}`}
                            >
                                <t.icon className="w-3.5 h-3.5" />
                                {t.label}
                                {active && (
                                    <motion.div 
                                        layoutId="activeModalTab"
                                        className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-sage"
                                    />
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Form content (scrollable) */}
                <div className="flex-1 overflow-y-auto p-5 text-xs scrollbar-none">
                    {error && (
                        <div className="mb-4 p-3 rounded-lg bg-status-critical/10 border border-status-critical/20 text-status-critical text-xs flex items-center gap-2">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    <form id="client-form" onSubmit={handleSave} className="space-y-4">
                        {/* GENERAL TAB */}
                        {activeTab === 'general' && (
                            <div className="space-y-4 animate-fade-in">
                                <div className="space-y-1">
                                    <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Workspace Name *</label>
                                    <input value={form.name} onChange={e => handleNameChange(e.target.value)} placeholder="e.g. Acme Corp" required className="w-full text-xs" />
                                </div>
                                <div className="space-y-1">
                                    <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Unique URL Slug *</label>
                                    <input value={form.slug} onChange={e => set('slug', e.target.value)} placeholder="e.g. acme-corp" className="w-full font-mono text-xs" required />
                                </div>
                                <div className="space-y-1">
                                    <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Contact Email</label>
                                    <input type="email" value={form.contactEmail} onChange={e => set('contactEmail', e.target.value)} placeholder="admin@acme.com" className="w-full text-xs" />
                                </div>
                                <div className="space-y-1">
                                    <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Contact Phone</label>
                                    <input value={form.contactPhone} onChange={e => set('contactPhone', e.target.value)} placeholder="+1 555-0100" className="w-full text-xs" />
                                </div>
                                <div className="space-y-1">
                                    <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Office Address</label>
                                    <input value={form.address} onChange={e => set('address', e.target.value)} placeholder="City Center, Suite 100" className="w-full text-xs" />
                                </div>
                            </div>
                        )}

                        {/* BILLING & QUOTAS TAB */}
                        {activeTab === 'billing' && (
                            <div className="space-y-4 animate-fade-in">
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1 col-span-2">
                                        <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Pricing Plan Link</label>
                                        <select 
                                            value={form.pricingPlanId} 
                                            onChange={e => {
                                                const pId = e.target.value;
                                                const matched = plans.find(p => String(p.id) === pId);
                                                if (matched) {
                                                    setForm(prev => ({
                                                        ...prev,
                                                        pricingPlanId: pId,
                                                        maxUsers: matched.users,
                                                        maxSensors: matched.sensors,
                                                    }));
                                                } else {
                                                    set('pricingPlanId', pId);
                                                }
                                            }}
                                            className="w-full text-xs cursor-pointer font-medium"
                                        >
                                            <option value="">-- No Direct Plan Association --</option>
                                            {plans.map(p => (
                                                <option key={p.id} value={p.id}>{p.name} ({p.price} TND / {p.interval})</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="space-y-1">
                                        <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Billing Interval</label>
                                        <select value={form.subscriptionInterval} onChange={e => set('subscriptionInterval', e.target.value)} className="w-full text-xs cursor-pointer">
                                            <option value="mo">Monthly</option>
                                            <option value="6mo">6 Months</option>
                                            <option value="yr">Yearly</option>
                                        </select>
                                    </div>
                                    <div className="space-y-1">
                                        <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Base Quotas</label>
                                        <div className="flex gap-2">
                                            <div className="flex items-center gap-1.5 flex-1 bg-bg-primary border border-border-primary/40 px-2.5 py-1.5 rounded-lg">
                                                <Users className="w-3.5 h-3.5 text-text-tertiary" />
                                                <input type="number" min={1} value={form.maxUsers} onChange={e => set('maxUsers', +e.target.value)} className="bg-transparent border-none p-0 w-full focus:ring-0 text-center text-xs" title="Max Users" />
                                            </div>
                                            <div className="flex items-center gap-1.5 flex-1 bg-bg-primary border border-border-primary/40 px-2.5 py-1.5 rounded-lg">
                                                <Cpu className="w-3.5 h-3.5 text-text-tertiary" />
                                                <input type="number" min={1} value={form.maxSensors} onChange={e => set('maxSensors', +e.target.value)} className="bg-transparent border-none p-0 w-full focus:ring-0 text-center text-xs" title="Max Devices" />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="border-t border-border-primary/20 pt-3" />

                                {/* General discount */}
                                <div className="bg-bg-primary/40 border border-border-primary/30 p-3 rounded-xl grid grid-cols-2 gap-3">
                                    <div className="col-span-2">
                                        <h4 className="font-bold text-text-primary text-[11px] uppercase tracking-wider flex items-center gap-1">
                                            <CreditCard className="w-3.5 h-3.5 text-brand-sage" /> Subscription Discount
                                        </h4>
                                    </div>
                                    <div className="space-y-1">
                                        <label className="block text-[9px] font-bold text-text-tertiary uppercase">Amount</label>
                                        <input type="number" min={0} value={form.discountAmount} onChange={e => set('discountAmount', +e.target.value)} className="w-full text-xs" />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="block text-[9px] font-bold text-text-tertiary uppercase">Type</label>
                                        <select value={form.discountType} onChange={e => set('discountType', e.target.value)} className="w-full text-xs cursor-pointer">
                                            <option value="fixed">Fixed TND</option>
                                            <option value="percentage">% Percent</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="border-t border-border-primary/20 pt-3" />

                                {/* Custom Contract Overrides */}
                                <div className="space-y-3">
                                    <div className="flex items-center gap-2">
                                        <input 
                                            type="checkbox" 
                                            id="use-custom-overrides" 
                                            checked={useCustomOverrides} 
                                            onChange={e => {
                                                setUseCustomOverrides(e.target.checked);
                                                if (e.target.checked && !form.customPlanOverrides) {
                                                    set('customPlanOverrides', {
                                                        maxSensors: form.maxSensors,
                                                        maxUsers: form.maxUsers,
                                                        logVisibilityPeriodDays: 30,
                                                        maxAgentVersion: 'latest',
                                                        rules: true,
                                                        ml: false,
                                                        mlLatestAccess: false,
                                                        coldStorageEnabled: false,
                                                    });
                                                }
                                            }}
                                            className="w-4 h-4 rounded border-border-medium text-brand-sage focus:ring-brand-sage/30 bg-bg-primary cursor-pointer"
                                        />
                                        <label htmlFor="use-custom-overrides" className="font-semibold text-text-secondary cursor-pointer select-none">
                                            Apply Bespoke Contract Parameter Overrides
                                        </label>
                                    </div>

                                    {useCustomOverrides && (
                                        <div className="p-3 border border-brand-sage/30 bg-brand-sage/5 rounded-xl space-y-3 animate-fade-in">
                                            <div className="grid grid-cols-2 gap-3">
                                                <div>
                                                    <label className="block text-[9px] font-bold text-text-tertiary uppercase mb-1">Max Sensors Override</label>
                                                    <input 
                                                        type="number" 
                                                        value={form.customPlanOverrides?.maxSensors ?? form.maxSensors} 
                                                        onChange={e => set('customPlanOverrides', { ...form.customPlanOverrides, maxSensors: +e.target.value })}
                                                        className="w-full text-xs" 
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-[9px] font-bold text-text-tertiary uppercase mb-1">Max Users Override</label>
                                                    <input 
                                                        type="number" 
                                                        value={form.customPlanOverrides?.maxUsers ?? form.maxUsers} 
                                                        onChange={e => set('customPlanOverrides', { ...form.customPlanOverrides, maxUsers: +e.target.value })}
                                                        className="w-full text-xs" 
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-[9px] font-bold text-text-tertiary uppercase mb-1">Log Visibility period</label>
                                                    <select 
                                                        value={form.customPlanOverrides?.logVisibilityPeriodDays ?? 30} 
                                                        onChange={e => set('customPlanOverrides', { ...form.customPlanOverrides, logVisibilityPeriodDays: +e.target.value })}
                                                        className="w-full text-xs cursor-pointer"
                                                    >
                                                        <option value="30">30 Days</option>
                                                        <option value="90">90 Days</option>
                                                        <option value="180">180 Days</option>
                                                        <option value="365">365 Days</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="block text-[9px] font-bold text-text-tertiary uppercase mb-1">Agent Max Version</label>
                                                    <input 
                                                        type="text" 
                                                        value={form.customPlanOverrides?.maxAgentVersion ?? 'latest'} 
                                                        onChange={e => set('customPlanOverrides', { ...form.customPlanOverrides, maxAgentVersion: e.target.value })}
                                                        className="w-full text-xs font-mono" 
                                                    />
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border-primary/20">
                                                {[
                                                    { key: 'rules', label: 'Rules Engine' },
                                                    { key: 'ml', label: 'ML Engine' },
                                                    { key: 'mlLatestAccess', label: 'ML Latest Version' },
                                                    { key: 'coldStorageEnabled', label: 'Log Cold Storage' },
                                                ].map(o => (
                                                    <div key={o.key} className="flex items-center gap-1.5">
                                                        <input 
                                                            type="checkbox" 
                                                            id={`override-${o.key}`} 
                                                            checked={form.customPlanOverrides?.[o.key] ?? false} 
                                                            onChange={e => set('customPlanOverrides', { ...form.customPlanOverrides, [o.key]: e.target.checked })}
                                                            className="w-3.5 h-3.5 rounded border-border-medium text-brand-sage focus:ring-brand-sage/30 bg-bg-primary cursor-pointer" 
                                                        />
                                                        <label htmlFor={`override-${o.key}`} className="text-[10px] text-text-secondary cursor-pointer select-none">{o.label}</label>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* ADD-ONS TAB */}
                        {activeTab === 'addons' && (
                            <div className="space-y-3 animate-fade-in">
                                <h4 className="font-bold text-text-primary text-[11px] uppercase tracking-wider mb-1">Select Active Add-ons</h4>
                                {addons.length === 0 ? (
                                    <p className="text-xs text-text-tertiary italic">No subscription addons exist in finance metrics database.</p>
                                ) : (
                                    <div className="space-y-3.5">
                                        {addons.map(addon => {
                                            const activeAddon = form.addOns.find(a => (typeof a === 'string' ? a === addon.key : a.key === addon.key));
                                            const isChecked = !!activeAddon;
                                            const qty = typeof activeAddon === 'object' ? (activeAddon.quantity ?? 1) : 1;
                                            const overridePrice = typeof activeAddon === 'object' ? (activeAddon.priceOverride ?? '') : '';
                                            const adDiscount = typeof activeAddon === 'object' ? (activeAddon.discountAmount ?? 0) : 0;
                                            const adDiscountType = typeof activeAddon === 'object' ? (activeAddon.discountType ?? 'fixed') : 'fixed';

                                            const handleToggleAddon = (checked: boolean) => {
                                                let newAddons = [...form.addOns];
                                                if (checked) {
                                                    newAddons.push({
                                                        key: addon.key, quantity: 1, priceOverride: undefined,
                                                        discountAmount: 0, discountType: 'fixed'
                                                    });
                                                } else {
                                                    newAddons = newAddons.filter(a => (typeof a === 'string' ? a !== addon.key : a.key !== addon.key));
                                                }
                                                set('addOns', newAddons);
                                            };

                                            const handleUpdateField = (field: string, value: any) => {
                                                const newAddons = form.addOns.map(a => {
                                                    const currentKey = typeof a === 'string' ? a : a.key;
                                                    if (currentKey === addon.key) {
                                                        const obj = typeof a === 'string' ? { key: a } : { ...a };
                                                        return { ...obj, [field]: value };
                                                    }
                                                    return a;
                                                });
                                                set('addOns', newAddons);
                                            };

                                            return (
                                                <div key={addon.id} className="p-3 border border-border-primary/40 rounded-xl bg-bg-primary/30 flex flex-col gap-2.5 transition-all hover:border-brand-sage/50">
                                                    <div className="flex items-center justify-between">
                                                        <div className="flex items-center gap-2">
                                                            <input 
                                                                type="checkbox" 
                                                                id={`addon-chk-${addon.id}`}
                                                                checked={isChecked}
                                                                onChange={e => handleToggleAddon(e.target.checked)}
                                                                className="w-4 h-4 rounded border-border-medium text-brand-sage focus:ring-brand-sage/30 bg-bg-primary cursor-pointer"
                                                            />
                                                            <label htmlFor={`addon-chk-${addon.id}`} className="font-semibold text-text-primary cursor-pointer hover:text-brand-teal transition-colors select-none">
                                                                {addon.name} <span className="text-[10px] text-text-tertiary font-normal">({addon.price} TND / {addon.interval})</span>
                                                            </label>
                                                        </div>
                                                        {isChecked && (
                                                            <span className="text-[8px] font-extrabold text-brand-sage bg-brand-sage/10 px-1.5 py-0.5 rounded border border-brand-sage/20 uppercase">Active</span>
                                                        )}
                                                    </div>

                                                    {isChecked && (
                                                        <div className="grid grid-cols-4 gap-2 pt-2 border-t border-border-primary/20 animate-fade-in">
                                                            <div>
                                                                <label className="block text-[8px] font-bold text-text-tertiary uppercase mb-0.5">Quantity</label>
                                                                <input type="number" min={1} value={qty} onChange={e => handleUpdateField('quantity', +e.target.value)} className="w-full text-xs p-1" />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[8px] font-bold text-text-tertiary uppercase mb-0.5">Price Custom</label>
                                                                <input type="number" min={0} placeholder={`${addon.price}`} value={overridePrice} onChange={e => handleUpdateField('priceOverride', e.target.value === '' ? undefined : +e.target.value)} className="w-full text-xs p-1" />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[8px] font-bold text-text-tertiary uppercase mb-0.5">Discount</label>
                                                                <input type="number" min={0} value={adDiscount} onChange={e => handleUpdateField('discountAmount', +e.target.value)} className="w-full text-xs p-1" />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[8px] font-bold text-text-tertiary uppercase mb-0.5">Type</label>
                                                                <select value={adDiscountType} onChange={e => handleUpdateField('discountType', e.target.value)} className="w-full text-[9px] p-1 cursor-pointer">
                                                                    <option value="fixed">Fixed TND</option>
                                                                    <option value="percentage">% Percent</option>
                                                                </select>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* DANGER ZONE TAB (EDIT ONLY) */}
                        {activeTab === 'danger' && !isNew && (
                            <div className="space-y-4 animate-fade-in">
                                <div className="border border-status-critical/30 bg-status-critical/5 rounded-xl p-3.5 text-xs text-text-secondary leading-relaxed">
                                    <div className="flex items-center gap-2 mb-2 font-bold text-status-critical">
                                        <ShieldAlert className="w-4 h-4" />
                                        <span>Administrative Risk Notice</span>
                                    </div>
                                    Suspending the client will immediately terminate sensor fleet connectivity and administrator sessions across all organization domains. Permanent deletion is irreversible and erases all database exclusions and audit histories.
                                </div>

                                {!client.isActive && (
                                    <div className="bg-bg-primary/50 border border-border-primary/40 rounded-xl p-3 space-y-1.5 font-mono text-[10px] text-text-secondary">
                                        <div className="flex justify-between">
                                            <span className="text-text-tertiary">Subscription Status:</span>
                                            <span className="font-bold uppercase text-status-critical">{client.subscriptionStatus || 'suspended'}</span>
                                        </div>
                                        {client.suspensionReason && (
                                            <div className="flex justify-between">
                                                <span className="text-text-tertiary">Reason:</span>
                                                <span className="font-bold text-text-primary uppercase">{client.suspensionReason}</span>
                                            </div>
                                        )}
                                        {client.suspendedAt && (
                                            <div className="flex justify-between">
                                                <span className="text-text-tertiary">Suspended At:</span>
                                                <span className="font-bold text-text-primary">{new Date(client.suspendedAt).toLocaleString()}</span>
                                            </div>
                                        )}
                                        {client.gracePeriodEndsAt && (
                                            <div className="flex justify-between">
                                                <span className="text-text-tertiary">Grace Period Ends:</span>
                                                <span className="font-bold text-status-warning">{new Date(client.gracePeriodEndsAt).toLocaleString()}</span>
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div className="flex flex-col gap-2.5 pt-2">
                                    {client.isActive ? (
                                        <div className="space-y-3">
                                            <div className="space-y-1">
                                                <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Suspension Reason</label>
                                                <select 
                                                    value={suspendReason} 
                                                    onChange={e => setSuspendReason(e.target.value as any)} 
                                                    className="w-full text-xs cursor-pointer bg-bg-primary border border-border-primary/30 rounded px-2.5 py-1.5 text-text-primary focus:ring-1 focus:ring-brand-teal focus:border-brand-teal"
                                                >
                                                    <option value="manual">Manual Administrative Hold</option>
                                                    <option value="payment_failed">Payment Delinquency / Failed Auto-Charge</option>
                                                    <option value="cancelled">Subscription Cancellation / Account Closed</option>
                                                </select>
                                            </div>
                                            <button 
                                                type="button"
                                                onClick={handleToggleStatus}
                                                disabled={actionLoading !== ''}
                                                className="w-full py-2.5 rounded-lg border border-status-warning text-status-warning hover:bg-status-warning/10 font-bold transition-all text-center flex items-center justify-center gap-2 cursor-pointer"
                                            >
                                                <Power className="w-4 h-4" />
                                                {actionLoading === 'toggle' ? 'Suspending Workspace...' : 'Suspend Workspace Node'}
                                            </button>
                                        </div>
                                    ) : (
                                        <button 
                                            type="button"
                                            onClick={handleToggleStatus}
                                            disabled={actionLoading !== ''}
                                            className="w-full py-2.5 rounded-lg border border-status-success text-status-success hover:bg-status-success/10 font-bold transition-all text-center flex items-center justify-center gap-2 cursor-pointer"
                                        >
                                            <Power className="w-4 h-4" />
                                            {actionLoading === 'toggle' ? 'Reactivating Workspace...' : 'Re-Activate Workspace Node'}
                                        </button>
                                    )}
                                    <button 
                                        type="button"
                                        onClick={handleDelete}
                                        disabled={actionLoading !== ''}
                                        className="w-full py-2.5 rounded-lg border border-status-critical text-status-critical hover:bg-status-critical/10 font-bold transition-all text-center flex items-center justify-center gap-2 cursor-pointer"
                                    >
                                        <Trash2 className="w-4 h-4" />
                                        {actionLoading === 'delete' ? 'Deleting Database Rows...' : 'Irreversibly Delete Workspace'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </form>
                </div>

                {/* Live Billing and Footer */}
                <div className="px-5 py-4 border-t border-border-primary/30 bg-bg-primary flex flex-col sm:flex-row items-center gap-4 justify-between shrink-0">
                    {/* Compact Billing summary */}
                    <div className="text-left font-data w-full sm:w-auto">
                        <span className="text-[10px] font-bold text-text-tertiary uppercase block">Current Billing Rate</span>
                        <div className="flex items-baseline gap-1 mt-0.5">
                            <span className="text-sm font-bold text-brand-teal">{monthlyTotal.toFixed(2)}</span>
                            <span className="text-[9px] font-semibold text-text-secondary uppercase">TND / {interval}</span>
                        </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 justify-end w-full sm:w-auto">
                        <button type="button" onClick={onClose} className="px-4 py-2 border border-border-primary/50 text-text-secondary hover:text-text-primary bg-bg-secondary hover:bg-bg-tertiary transition-colors rounded-full font-bold cursor-pointer">
                            Cancel
                        </button>
                        {activeTab !== 'danger' && (
                            <button 
                                type="submit" 
                                form="client-form"
                                disabled={saving}
                                className="px-5 py-2 bg-brand-teal text-white border border-brand-teal hover:bg-brand-teal/90 shadow-sm rounded-full font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                            >
                                {saving ? (
                                    <>
                                        <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Saving...
                                    </>
                                ) : (
                                    <>
                                        <ShieldCheck className="w-3.5 h-3.5" /> Save Workspace
                                    </>
                                )}
                            </button>
                        )}
                    </div>
                </div>
            </motion.div>
        </div>
    );
}

// ─── Main Clients Page ────────────────────────────────────────────────────────

export default function ClientsPage() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [clients, setClients] = useState<Client[]>([]);
    
    // Filters
    const [search, setSearch] = useState('');
    const [filterPlan, setFilterPlan] = useState('');
    const [filterStatus, setFilterStatus] = useState('');
    
    // UI State
    const [selectedClient, setSelectedClient] = useState<Client | {id: 'new'} | null>(null);

    const load = useCallback(async () => {
        setLoading(true); setError('');
        try {
            const data = await clientsService.getAll({
                search: search || undefined,
                plan: filterPlan || undefined,
                isActive: filterStatus || undefined,
            });
            setClients(Array.isArray(data) ? data : []);
        } catch { 
            setError('Failed to query organizational client workspaces.'); 
        } finally { 
            setLoading(false); 
        }
    }, [search, filterPlan, filterStatus]);

    useEffect(() => { load(); }, [load]);

    const total = clients.length;
    const active = clients.filter(c => c.isActive).length;
    const inactive = total - active;

    const totalSensors = clients.reduce((acc, c) => acc + (c.sensors?.filter(s => s.status !== 'decommissioned').length || 0), 0);
    const customContracts = clients.filter(c => !!c.customPlanOverrides && Object.keys(c.customPlanOverrides).length > 0).length;

    const planLabel = (p: string) => ({ starter: 'Starter', professional: 'Pro', enterprise: 'Enterprise' }[p?.toLowerCase()] || p);

    const containerVariants = {
        hidden: { opacity: 0 },
        show: {
            opacity: 1,
            transition: { staggerChildren: 0.04 }
        }
    };

    const itemVariants = {
        hidden: { y: 8, opacity: 0 },
        show: { y: 0, opacity: 1, transition: { type: "spring", stiffness: 140, damping: 18 } }
    };

    return (
        <motion.div 
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="space-y-6 pb-16"
        >
            <AnimatePresence>
                {selectedClient && (
                    <ClientModal 
                        client={selectedClient as Client} 
                        onClose={() => setSelectedClient(null)} 
                        onRefresh={load} 
                    />
                )}
            </AnimatePresence>

            {/* Title & Metadata Ticker */}
            <motion.div variants={itemVariants} className="flex flex-col gap-2.5">
                <div>
                    <h1 className="text-3xl font-display font-medium tracking-tight text-brand-teal">
                        Client Workspaces
                    </h1>
                    <p className="text-xs text-text-tertiary mt-0.5">
                        Manage multi-tenant boundaries, system configuration profiles, billing plans, and node caps.
                    </p>
                </div>

                {/* Inline Muted Stats Ticker Bar */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-text-secondary font-medium pt-1 border-t border-border-primary/20">
                    <span className="flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-brand-teal" />
                        Workspaces: <strong className="text-text-primary">{total}</strong> 
                        <span className="text-text-tertiary font-normal">({active} active · {inactive} suspended)</span>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>
                    <span className="flex items-center gap-1.5">
                        <Cpu className="w-3.5 h-3.5 text-brand-sage" />
                        Fleet Devices: <strong className="text-text-primary">{totalSensors}</strong>
                    </span>
                    <span className="text-text-tertiary font-normal select-none">•</span>
                    <span className="flex items-center gap-1.5">
                        <Settings2 className="w-3.5 h-3.5 text-brand-teal" />
                        Bespoke Contracts: <strong className="text-text-primary">{customContracts}</strong>
                    </span>
                </div>
            </motion.div>

            {/* Compacted Filters row */}
            <motion.div variants={itemVariants} className="flex flex-row items-center gap-3 justify-between bg-bg-secondary/40 border border-border-primary/40 rounded-xl p-2 shadow-sm backdrop-blur-md overflow-x-auto scrollbar-none">
                {/* Search */}
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-tertiary" />
                    <input
                        value={search} 
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Search workspace..."
                        className="w-full bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg pl-8 pr-2.5 py-1 text-xs outline-none focus:border-brand-sage focus:bg-bg-primary transition-all placeholder-text-tertiary"
                    />
                </div>

                {/* Drops & Buttons */}
                <div className="flex flex-row items-center gap-2 shrink-0">
                    <select 
                        value={filterPlan} 
                        onChange={e => setFilterPlan(e.target.value)} 
                        className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                    >
                        <option value="">All Plans</option>
                        <option value="starter">Starter</option>
                        <option value="professional">Pro</option>
                        <option value="enterprise">Enterprise</option>
                    </select>

                    <select 
                        value={filterStatus} 
                        onChange={e => setFilterStatus(e.target.value)} 
                        className="bg-bg-primary/50 text-text-primary border border-border-primary/30 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer focus:border-brand-sage transition-colors h-7 font-sans"
                    >
                        <option value="">All Statuses</option>
                        <option value="true">Active Only</option>
                        <option value="false">Suspended Only</option>
                    </select>

                    <button 
                        onClick={load} 
                        className="p-1.5 rounded-lg border border-border-primary/30 hover:bg-bg-hover hover:text-brand-teal text-text-secondary transition-colors cursor-pointer"
                        title="Refresh Client List"
                    >
                        <RefreshCw className="w-3.5 h-3.5" />
                    </button>

                    <button 
                        onClick={() => setSelectedClient({id: 'new'})} 
                        className="btn btn-sm btn-primary flex items-center gap-1.5 text-xs h-7 px-3 cursor-pointer shadow-sm"
                    >
                        <Plus className="w-3.5 h-3.5" /> New Workspace
                    </button>
                </div>
            </motion.div>

            {/* Error notifications */}
            {error && (
                <motion.div variants={itemVariants} className="border border-status-critical/30 bg-status-critical-bg rounded-lg p-3 text-text-secondary text-xs flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-status-critical" />
                    <span>{error}</span>
                    <button onClick={() => setError('')} className="ml-auto cursor-pointer text-text-tertiary hover:text-text-primary">✕</button>
                </motion.div>
            )}

            {/* Table wrapper */}
            <motion.div variants={itemVariants} className="card overflow-hidden border border-border-primary/45 shadow-sm">
                {loading ? (
                    <div className="p-16 flex items-center justify-center text-text-tertiary text-xs">
                        <RefreshCw className="w-4 h-4 animate-spin mr-3 text-brand-sage" /> Syncing network clients registry...
                    </div>
                ) : clients.length === 0 ? (
                    <div className="p-16 flex flex-col items-center justify-center text-center">
                        <Building2 className="w-10 h-10 mb-3.5 opacity-25 text-brand-sage" />
                        <h4 className="text-sm font-bold text-text-secondary">No workspaces matched filters</h4>
                        <p className="text-xs text-text-tertiary mt-0.5">Adjust filter dropdowns or setup a new workspace client profile.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                            <thead>
                                <tr className="bg-brand-teal text-white border-b border-border-primary/30">
                                    <th className="pl-6 py-3.5 text-xs font-bold uppercase tracking-wider text-white">Organization</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Subscription & Flags</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Seat Usage</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Node Quota</th>
                                    <th className="py-3.5 text-xs font-bold uppercase tracking-wider text-white">Contact Info</th>
                                    <th className="pr-6 py-3.5 text-right text-xs font-bold uppercase tracking-wider text-white">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border-primary/20 text-xs bg-bg-secondary">
                                {clients.map(client => {
                                    const hasOverrides = !!client.customPlanOverrides && Object.keys(client.customPlanOverrides).length > 0;
                                    const addonCount = client.addOns ? client.addOns.length : 0;
                                    const discountApplied = !!(client.discountAmount && client.discountAmount > 0);

                                    const userCount = client.users?.length ?? 0;
                                    const sensorCount = client.sensors?.filter(s => s.status !== 'decommissioned').length ?? 0;

                                    const userPercentage = Math.min(100, (userCount / (client.maxUsers || 1)) * 100);
                                    const sensorPercentage = Math.min(100, (sensorCount / (client.maxSensors || 1)) * 100);

                                    return (
                                        <tr 
                                            key={client.id}
                                            onClick={() => setSelectedClient(client)}
                                            className="hover:bg-bg-tertiary/50 transition-all cursor-pointer group"
                                        >
                                            {/* Organization name and status */}
                                            <td className="pl-6 py-4">
                                                <div className="flex items-center gap-3">
                                                    {/* Status indicator pulse dot */}
                                                    <span className="relative flex h-2 w-2 shrink-0">
                                                        {client.isActive ? (
                                                            <>
                                                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-status-healthy opacity-75"></span>
                                                                <span className="relative inline-flex rounded-full h-2 w-2 bg-status-healthy"></span>
                                                            </>
                                                        ) : (
                                                            <span className="relative inline-flex rounded-full h-2 w-2 bg-status-critical"></span>
                                                        )}
                                                    </span>
                                                    <div>
                                                        <span className="font-bold text-text-primary text-sm group-hover:text-brand-teal transition-colors">{client.name}</span>
                                                        <span className="text-[10px] text-text-tertiary font-mono block mt-0.5">{client.slug}</span>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Subscription Plan details */}
                                            <td className="py-4">
                                                <div>
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="font-bold uppercase tracking-wider text-text-secondary text-[10px]">
                                                            {planLabel(client.subscriptionPlan)} Plan
                                                        </span>
                                                        {renderStatusBadge(client.subscriptionStatus, client.isActive)}
                                                    </div>
                                                    {client.expiresAt && (() => {
                                                        const expiry = new Date(client.expiresAt);
                                                        const now = new Date();
                                                        const diffTime = expiry.getTime() - now.getTime();
                                                        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                                                        const isExpiringSoon = diffDays >= 0 && diffDays <= 14 && client.subscriptionStatus !== 'suspended' && client.subscriptionStatus !== 'cancelled';
                                                        return (
                                                            <span className={`text-[9px] block mt-0.5 ${isExpiringSoon ? 'text-status-warning font-bold' : 'text-text-tertiary'}`}>
                                                                {isExpiringSoon ? `⚠ Expires in ${diffDays} days` : `Expires: ${expiry.toLocaleDateString()}`}
                                                            </span>
                                                        );
                                                    })()}
                                                    <div className="flex flex-wrap gap-1 mt-1">
                                                        {hasOverrides && (
                                                            <span className="text-[8px] font-extrabold text-brand-teal bg-brand-teal/5 border border-brand-teal/20 px-1 py-0.5 rounded leading-none">
                                                                OVERRIDE
                                                            </span>
                                                        )}
                                                        {addonCount > 0 && (
                                                            <span className="text-[8px] font-extrabold text-brand-sage bg-brand-sage/5 border border-brand-sage/20 px-1 py-0.5 rounded leading-none">
                                                                +{addonCount} ADDONS
                                                            </span>
                                                        )}
                                                        {discountApplied && (
                                                            <span className="text-[8px] font-extrabold text-status-success bg-status-success/5 border border-status-success/20 px-1 py-0.5 rounded leading-none">
                                                                DISCOUNT
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>

                                            {/* User seat quota progress */}
                                            <td className="py-4 pr-4">
                                                <div className="max-w-[120px] space-y-1">
                                                    <div className="flex justify-between text-[10px] text-text-secondary font-mono leading-none">
                                                        <span>Seats:</span>
                                                        <span className="font-bold text-text-primary">{userCount} / {client.maxUsers}</span>
                                                    </div>
                                                    <div className="w-full h-1 bg-bg-tertiary rounded-full overflow-hidden">
                                                        <div 
                                                            className="h-full rounded-full bg-brand-sage transition-all duration-300" 
                                                            style={{ width: `${userPercentage}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Node quotas usage progress */}
                                            <td className="py-4 pr-4">
                                                {(() => {
                                                    const suspendedSensorCount = client.sensors?.filter(s => s.status === 'suspended').length ?? 0;
                                                    return (
                                                        <div className="max-w-[120px] space-y-1">
                                                            <div className="flex justify-between text-[10px] text-text-secondary font-mono leading-none">
                                                                <span>Nodes:</span>
                                                                <span className="font-bold text-text-primary">{sensorCount} / {client.maxSensors}</span>
                                                            </div>
                                                            <div className="w-full h-1 bg-bg-tertiary rounded-full overflow-hidden">
                                                                <div 
                                                                    className="h-full rounded-full bg-brand-teal transition-all duration-300" 
                                                                    style={{ width: `${sensorPercentage}%` }}
                                                                />
                                                            </div>
                                                            {suspendedSensorCount > 0 && (
                                                                <span className="text-[9px] text-status-critical font-bold block mt-1 leading-none">
                                                                    ⚠ {suspendedSensorCount} suspended
                                                                </span>
                                                            )}
                                                        </div>
                                                    );
                                                })()}
                                            </td>

                                            {/* Contact Details */}
                                            <td className="py-4 max-w-[160px] truncate">
                                                {client.contactEmail ? (
                                                    <a 
                                                        href={`mailto:${client.contactEmail}`}
                                                        className="text-text-secondary hover:text-brand-teal hover:underline font-medium block truncate"
                                                        onClick={e => e.stopPropagation()}
                                                    >
                                                        {client.contactEmail}
                                                    </a>
                                                ) : (
                                                    <span className="text-text-tertiary italic">No email</span>
                                                )}
                                                {client.contactPhone && (
                                                    <span className="text-[10px] text-text-tertiary block mt-0.5">{client.contactPhone}</span>
                                                )}
                                            </td>

                                            {/* Actions */}
                                            <td className="pr-6 py-4 text-right" onClick={e => e.stopPropagation()}>
                                                <div className="flex items-center justify-end gap-1">
                                                    <button
                                                        onClick={() => setSelectedClient(client)}
                                                        className="p-1 text-text-secondary hover:text-brand-teal hover:bg-brand-teal/5 rounded-lg transition-colors cursor-pointer"
                                                        title="Configure Workspace Settings"
                                                    >
                                                        <Settings className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={async () => {
                                                            try {
                                                                client.isActive ? await clientsService.deactivate(client.id) : await clientsService.activate(client.id);
                                                                await load();
                                                            } catch {
                                                                setError('Failed to toggle status.');
                                                            }
                                                        }}
                                                        className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                                            client.isActive ? 'text-status-success hover:bg-emerald-500/10' : 'text-text-tertiary hover:bg-slate-500/10'
                                                        }`}
                                                        title={client.isActive ? "Deactivate Workspace" : "Activate Workspace"}
                                                    >
                                                        <Power className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={async () => {
                                                            if (!confirm(`Are you sure you want to permanently delete ${client.name}?`)) return;
                                                            try {
                                                                await clientsService.delete(client.id);
                                                                await load();
                                                            } catch {
                                                                setError('Failed to delete workspace.');
                                                            }
                                                        }}
                                                        className="p-1 text-text-tertiary hover:text-status-critical hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                                                        title="Delete Workspace"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </motion.div>
        </motion.div>
    );
}
