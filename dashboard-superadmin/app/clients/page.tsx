'use client';

import { useState, useEffect, useCallback } from 'react';
import {
    Building2, Plus, Search, RefreshCw, CheckCircle, XCircle,
    Users, Cpu, AlertCircle, Settings, ShieldAlert, ChevronRight, Settings2, CreditCard
} from 'lucide-react';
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
        danger: 'bg-status-danger/10 text-status-danger border-status-danger/20',
        warning: 'bg-status-warning/10 text-status-warning border-status-warning/20',
    };
    return (
        <span className={`px-2 py-0.5 rounded text-xs font-medium border flex items-center gap-1 w-fit ${variants[variant]}`}>
            {children}
        </span>
    );
}

// ─── Client Modal (Master-Detail) ──────────────────────────────────────────

function ClientModal({ client, onClose, onRefresh }: { client: Client | null, onClose: () => void, onRefresh: () => Promise<void> }) {
    const [activeTab, setActiveTab] = useState<'overview' | 'danger'>('overview');
    
    // Overview Tab State
    const [form, setForm] = useState<ClientFormData>(EMPTY_FORM);
    const [plans, setPlans] = useState<any[]>([]);
    const [addons, setAddons] = useState<any[]>([]);
    const [useCustomOverrides, setUseCustomOverrides] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    
    const [actionLoading, setActionLoading] = useState('');

    useEffect(() => {
        financeService.getPlans().then(setPlans).catch(err => console.error("Failed to load plans:", err));
        financeService.getAddons().then(setAddons).catch(err => console.error("Failed to load addons:", err));
    }, []);

    useEffect(() => {
        if (client) {
            setForm({
                name: client.name, slug: client.slug,
                contactEmail: client.contactEmail || '', contactPhone: client.contactPhone || '',
                address: client.address || '', 
                subscriptionInterval: client.subscriptionInterval || 'mo',
                maxUsers: client.maxUsers, maxSensors: client.maxSensors,
                pricingPlanId: client.pricingPlanId ? String(client.pricingPlanId) : '',
                customPlanOverrides: client.customPlanOverrides || null,
                discountAmount: client.discountAmount || 0,
                discountType: client.discountType || 'fixed',
                addOns: client.addOns || [],
            });
            setUseCustomOverrides(!!client.customPlanOverrides && Object.keys(client.customPlanOverrides).length > 0);
            setActiveTab('overview');
        } else {
            setForm({
                ...EMPTY_FORM,
                subscriptionInterval: 'mo',
                pricingPlanId: '',
                customPlanOverrides: null,
                discountAmount: 0,
                discountType: 'fixed',
                addOns: [],
            } as any);
            setUseCustomOverrides(false);
            setActiveTab('overview');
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
    const addonBreakdown: { name: string; cost: number; details: string }[] = [];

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

        const unit = currentKey === 'cold-storage' ? 'GB' : (qty === 1 ? 'Device' : 'Devices');
        addonBreakdown.push({
            name: globalAddon.name,
            cost,
            details: `${qty} ${unit} * ${price} TND${discount > 0 ? ` (less ${discount}${discountType === 'percentage' ? '%' : ' TND'} disc.)` : ''}`
        });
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
        
        // Auto resolve subscription plan key from pricing plan
        const matched = plans.find(p => String(p.id) === form.pricingPlanId);
        const subPlan = matched ? matched.name.toLowerCase() : 'starter';

        const submission = {
            ...form,
            subscriptionPlan: subPlan,
            pricingPlanId: form.pricingPlanId ? parseInt(form.pricingPlanId) : null,
            customPlanOverrides: useCustomOverrides ? (form.customPlanOverrides || {}) : null,
        };

        // Clean empty string values to prevent backend validation errors (like IsEmail on empty string)
        const cleanedSubmission = Object.fromEntries(
            Object.entries(submission).map(([k, v]) => [k, v === '' ? undefined : v])
        );

        try {
            if (client.id === 'new') {
                await clientsService.create(cleanedSubmission as any);
            } else {
                await clientsService.update(client.id, cleanedSubmission as any);
            }
            await onRefresh();
            onClose();
        } catch (err: any) {
            setError(err?.response?.data?.message || 'Failed to save client.');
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
            setError('Failed to delete client.');
            setActionLoading('');
        }
    };
    
    const handleToggleStatus = async () => {
        setActionLoading('toggle');
        try {
            client.isActive ? await clientsService.deactivate(client.id) : await clientsService.activate(client.id);
            await onRefresh();
            onClose();
        } catch (err: any) {
            setError('Failed to change status.');
            setActionLoading('');
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm transition-opacity" onClick={onClose} />
            <div className="relative w-full max-w-[600px] max-h-[90vh] bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] z-50 flex flex-col shadow-2xl animate-fade-in overflow-hidden">
                {/* Header */}
                <div className="px-6 py-5 border-b border-border-subtle bg-bg-primary shrink-0">
                    <div className="flex items-start justify-between">
                        <div>
                            <h2 className="text-xl font-bold text-text-primary">
                                {client.id === 'new' ? 'Create New Client' : client.name}
                            </h2>
                            {client.id !== 'new' && (
                                <div className="flex items-center gap-3 mt-2">
                                    <Badge variant={client.isActive ? 'success' : 'default'}>
                                        {client.isActive ? <CheckCircle className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                                        {client.isActive ? 'Active' : 'Inactive'}
                                    </Badge>
                                    <span className="text-xs text-text-tertiary font-mono">{client.slug}</span>
                                </div>
                            )}
                        </div>
                        <button onClick={onClose} className="p-2 -mr-2 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-full transition-colors cursor-pointer">✕</button>
                    </div>
                    
                    {/* Tabs */}
                    {client.id !== 'new' && (
                        <div className="flex gap-6 mt-6 border-b border-border-subtle">
                            {[
                                { id: 'overview', label: 'Overview', icon: Settings },
                                { id: 'danger', label: 'Danger Zone', icon: ShieldAlert },
                            ].map(t => (
                                <button
                                    key={t.id}
                                    onClick={() => setActiveTab(t.id as any)}
                                    className={`flex items-center gap-2 pb-3 px-1 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
                                        activeTab === t.id 
                                            ? 'border-text-primary text-text-primary' 
                                            : 'border-transparent text-text-tertiary hover:text-text-secondary'
                                    }`}
                                >
                                    <t.icon className="w-4 h-4" /> {t.label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-6 text-sm">
                    {error && (
                        <div className="mb-6 p-3 rounded-[var(--radius-md)] bg-status-danger/10 border border-status-danger/20 text-status-danger text-sm flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
                        </div>
                    )}

                    {/* Overview Tab (and New Client Form) */}
                    {(activeTab === 'overview' || client.id === 'new') && (
                        <form id="client-form" onSubmit={handleSave} className="space-y-5">
                            <div className="grid grid-cols-2 gap-4">
                                <div className="col-span-2">
                                    <label className="block text-xs font-semibold text-text-tertiary mb-1.5 uppercase tracking-wider">Organisation Name *</label>
                                    <input value={form.name} onChange={e => handleNameChange(e.target.value)} placeholder="Acme Corp" required className="w-full" />
                                </div>
                                <div className="col-span-2">
                                    <label className="block text-xs font-semibold text-text-tertiary mb-1.5 uppercase tracking-wider">Slug *</label>
                                    <input value={form.slug} onChange={e => set('slug', e.target.value)} placeholder="acme-corp" className="w-full font-mono text-sm" required />
                                </div>
                                <div className="col-span-2 border-t border-border-subtle pt-4 mt-2" />
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary mb-1.5 uppercase tracking-wider">Contact Email</label>
                                    <input type="email" value={form.contactEmail} onChange={e => set('contactEmail', e.target.value)} placeholder="admin@acme.com" className="w-full" />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary mb-1.5 uppercase tracking-wider">Contact Phone</label>
                                    <input value={form.contactPhone} onChange={e => set('contactPhone', e.target.value)} placeholder="+1 555 0100" className="w-full" />
                                </div>
                                <div className="col-span-2">
                                    <label className="block text-xs font-semibold text-text-tertiary mb-1.5 uppercase tracking-wider">Address</label>
                                    <input value={form.address} onChange={e => set('address', e.target.value)} placeholder="123 Main St, City" className="w-full" />
                                </div>
                                <div className="col-span-2 border-t border-border-subtle pt-4 mt-2" />
                                
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary mb-1.5 uppercase tracking-wider">Linked Database Pricing Plan</label>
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
                                        className="w-full font-semibold"
                                    >
                                        <option value="">-- No Direct Link (Default Fallbacks Only) --</option>
                                        {plans.map(p => (
                                            <option key={p.id} value={p.id}>{p.name} ({p.price} TND / {p.interval})</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary mb-1.5 uppercase tracking-wider">Billing Frequency</label>
                                    <select value={form.subscriptionInterval} onChange={e => set('subscriptionInterval', e.target.value)} className="w-full">
                                        <option value="mo">Monthly</option>
                                        <option value="6mo">6 Months</option>
                                        <option value="yr">Yearly</option>
                                    </select>
                                </div>

                                <div className="col-span-2 grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-semibold text-text-tertiary mb-1.5 uppercase tracking-wider">Base Max Users</label>
                                        <input type="number" min={1} value={form.maxUsers} onChange={e => set('maxUsers', +e.target.value)} className="w-full" />
                                        <p className="text-[10px] text-text-tertiary mt-1">Overridden on save by chosen Pricing Plan limits.</p>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-text-tertiary mb-1.5 uppercase tracking-wider">Base Max Sensors</label>
                                        <input type="number" min={1} value={form.maxSensors} onChange={e => set('maxSensors', +e.target.value)} className="w-full" />
                                        <p className="text-[10px] text-text-tertiary mt-1">Overridden on save by chosen Pricing Plan limits.</p>
                                    </div>
                                </div>

                                <div className="col-span-2 border-t border-border-subtle pt-4 mt-2" />
                                
                                {/* Client-level Subscription Discount */}
                                <div className="col-span-2 grid grid-cols-2 gap-4 bg-bg-primary/40 border border-border-subtle p-4 rounded-[var(--radius-lg)]">
                                    <div className="col-span-2">
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-text-primary mb-1 flex items-center gap-1.5">
                                            <Settings2 className="w-3.5 h-3.5 text-brand-sage" /> General Subscription Discount
                                        </h4>
                                        <p className="text-[10px] text-text-tertiary">Apply a recurring discount on this client's base subscription pricing.</p>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1.5">Discount Amount</label>
                                        <input 
                                            type="number" 
                                            min={0}
                                            value={form.discountAmount} 
                                            onChange={e => set('discountAmount', +e.target.value)} 
                                            className="w-full" 
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1.5">Discount Type</label>
                                        <select 
                                            value={form.discountType} 
                                            onChange={e => set('discountType', e.target.value)} 
                                            className="w-full"
                                        >
                                            <option value="fixed">Fixed TND Discount</option>
                                            <option value="percentage">Percentage (%) Discount</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="col-span-2 border-t border-border-subtle pt-4 mt-2" />

                                {/* SaaS Add-ons Selection */}
                                <div className="col-span-2 bg-bg-primary/40 border border-border-subtle p-4 rounded-[var(--radius-lg)] space-y-4">
                                    <div>
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-text-primary mb-1 flex items-center gap-1.5">
                                            <Plus className="w-3.5 h-3.5 text-brand-teal" /> Active Client Add-ons
                                        </h4>
                                        <p className="text-[10px] text-text-tertiary">Attach optional storage, device capacity, or custom options to this client's subscription.</p>
                                    </div>
                                    
                                    {addons.length === 0 ? (
                                        <p className="text-xs text-text-tertiary italic">No global add-ons have been configured yet. Add them in Plan Management first!</p>
                                    ) : (
                                        <div className="space-y-4">
                                            {addons.map(addon => {
                                                const activeAddon = form.addOns.find(a => (typeof a === 'string' ? a === addon.key : a.key === addon.key));
                                                const isChecked = !!activeAddon;
                                                const qty = typeof activeAddon === 'object' ? (activeAddon.quantity ?? 1) : 1;
                                                const overridePrice = typeof activeAddon === 'object' ? (activeAddon.priceOverride ?? '') : '';
                                                const addonDiscount = typeof activeAddon === 'object' ? (activeAddon.discountAmount ?? 0) : 0;
                                                const addonDiscountType = typeof activeAddon === 'object' ? (activeAddon.discountType ?? 'fixed') : 'fixed';

                                                const handleToggleAddon = (checked: boolean) => {
                                                    let newAddons = [...form.addOns];
                                                    if (checked) {
                                                        newAddons.push({
                                                            key: addon.key,
                                                            quantity: 1,
                                                            priceOverride: undefined,
                                                            discountAmount: 0,
                                                            discountType: 'fixed'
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
                                                    <div key={addon.id} className="p-3 border border-border-subtle rounded bg-bg-secondary flex flex-col gap-3 transition-colors duration-150 hover:border-brand-teal/20">
                                                        <div className="flex items-center justify-between">
                                                            <div className="flex items-center gap-2.5">
                                                                <input 
                                                                    type="checkbox" 
                                                                    id={`addon-chk-${addon.id}`}
                                                                    checked={isChecked}
                                                                    onChange={e => handleToggleAddon(e.target.checked)}
                                                                    className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary cursor-pointer"
                                                                />
                                                                <label htmlFor={`addon-chk-${addon.id}`} className="text-xs font-semibold text-text-primary cursor-pointer hover:text-brand-teal transition-colors">
                                                                    {addon.name} <span className="text-[10px] text-text-tertiary font-normal font-mono">({addon.price} TND / {addon.interval})</span>
                                                                </label>
                                                            </div>
                                                            {isChecked && (
                                                                <span className="text-[9px] font-bold text-brand-teal bg-brand-teal/5 px-2 py-0.5 rounded border border-brand-teal/10 uppercase tracking-wide">Active</span>
                                                            )}
                                                        </div>

                                                        {isChecked && (
                                                            <div className="grid grid-cols-4 gap-2 pt-2 border-t border-border-subtle animate-fade-in">
                                                                <div>
                                                                    <label className="block text-[9px] font-semibold text-text-tertiary uppercase tracking-wider mb-1">
                                                                        {addon.key === 'cold-storage' ? 'Storage (GB)' : 'Protected Devices'}
                                                                    </label>
                                                                    <div className="relative flex items-center">
                                                                        <input 
                                                                            type="number" 
                                                                            min={1} 
                                                                            value={qty} 
                                                                            onChange={e => handleUpdateField('quantity', +e.target.value)} 
                                                                            className="w-full text-xs py-1 pl-1.5 pr-6 rounded border border-border-medium bg-bg-primary text-text-primary" 
                                                                        />
                                                                        <span className="absolute right-1.5 text-[9px] font-bold text-text-tertiary uppercase">
                                                                            {addon.key === 'cold-storage' ? 'GB' : 'dev'}
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                                <div>
                                                                    <label className="block text-[9px] font-semibold text-text-tertiary uppercase tracking-wider mb-1">Price Custom</label>
                                                                    <input 
                                                                        type="number" 
                                                                        min={0} 
                                                                        placeholder={`${addon.price}`}
                                                                        value={overridePrice} 
                                                                        onChange={e => handleUpdateField('priceOverride', e.target.value === '' ? undefined : +e.target.value)} 
                                                                        className="w-full text-xs py-1 px-1.5" 
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <label className="block text-[9px] font-semibold text-text-tertiary uppercase tracking-wider mb-1">Discount</label>
                                                                    <input 
                                                                        type="number" 
                                                                        min={0} 
                                                                        value={addonDiscount} 
                                                                        onChange={e => handleUpdateField('discountAmount', +e.target.value)} 
                                                                        className="w-full text-xs py-1 px-1.5" 
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <label className="block text-[9px] font-semibold text-text-tertiary uppercase tracking-wider mb-1">Type</label>
                                                                    <select 
                                                                        value={addonDiscountType} 
                                                                        onChange={e => handleUpdateField('discountType', e.target.value)} 
                                                                        className="w-full text-[10px] py-1 px-1"
                                                                    >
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

                                <div className="col-span-2 border-t border-border-subtle pt-4 mt-2" />
                                
                                <div className="col-span-2">
                                    <div className="flex items-center gap-2 mb-4">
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
                                            className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary cursor-pointer"
                                        />
                                        <label htmlFor="use-custom-overrides" className="text-sm font-semibold text-text-secondary cursor-pointer">
                                            Enable Custom Contract Overrides (Bespoke parameters)
                                        </label>
                                    </div>

                                    {useCustomOverrides && (
                                        <div className="p-4 border border-brand-teal/20 bg-brand-teal/5 rounded-[var(--radius-lg)] space-y-4">
                                            <div className="flex items-center justify-between border-b border-brand-teal/10 pb-2">
                                                <h4 className="text-xs font-bold uppercase tracking-wider text-brand-teal flex items-center gap-1.5">
                                                    <Building2 className="w-3.5 h-3.5" /> Custom Contract Overrides
                                                </h4>
                                                <span className="text-[10px] font-semibold text-brand-teal bg-brand-teal/10 px-2 py-0.5 rounded border border-brand-teal/20">Custom Mode Active</span>
                                            </div>
                                            
                                            <div className="grid grid-cols-2 gap-4">
                                                <div>
                                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1.5">Max Device Override</label>
                                                    <input 
                                                        type="number" 
                                                        value={form.customPlanOverrides?.maxSensors ?? form.maxSensors} 
                                                        onChange={e => {
                                                            const val = +e.target.value;
                                                            set('customPlanOverrides', { ...form.customPlanOverrides, maxSensors: val });
                                                        }} 
                                                        className="w-full bg-bg-primary text-text-primary border-border-medium rounded px-2.5 py-1.5 text-sm" 
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1.5">Max Seat Override</label>
                                                    <input 
                                                        type="number" 
                                                        value={form.customPlanOverrides?.maxUsers ?? form.maxUsers} 
                                                        onChange={e => {
                                                            const val = +e.target.value;
                                                            set('customPlanOverrides', { ...form.customPlanOverrides, maxUsers: val });
                                                        }} 
                                                        className="w-full bg-bg-primary text-text-primary border-border-medium rounded px-2.5 py-1.5 text-sm" 
                                                    />
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-2 gap-4">
                                                <div>
                                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1.5">Active Log Visibility</label>
                                                    <select 
                                                        value={form.customPlanOverrides?.logVisibilityPeriodDays ?? 30} 
                                                        onChange={e => {
                                                            const val = +e.target.value;
                                                            set('customPlanOverrides', { ...form.customPlanOverrides, logVisibilityPeriodDays: val });
                                                        }} 
                                                        className="w-full bg-bg-primary text-text-primary border-border-medium rounded px-2.5 py-1.5 text-sm"
                                                    >
                                                        <option value="30">30 Days</option>
                                                        <option value="90">90 Days</option>
                                                        <option value="180">180 Days</option>
                                                        <option value="365">365 Days</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-1.5">Max Agent Version</label>
                                                    <input 
                                                        type="text" 
                                                        value={form.customPlanOverrides?.maxAgentVersion ?? 'latest'} 
                                                        onChange={e => {
                                                            set('customPlanOverrides', { ...form.customPlanOverrides, maxAgentVersion: e.target.value });
                                                        }} 
                                                        className="w-full bg-bg-primary text-text-primary border-border-medium rounded px-2.5 py-1.5 text-sm font-mono" 
                                                    />
                                                </div>
                                            </div>

                                            <div className="space-y-2 pt-2 border-t border-brand-teal/10">
                                                <div className="flex items-center gap-2">
                                                    <input 
                                                        type="checkbox" 
                                                        id="override-rules" 
                                                        checked={form.customPlanOverrides?.rules ?? true} 
                                                        onChange={e => {
                                                            set('customPlanOverrides', { ...form.customPlanOverrides, rules: e.target.checked });
                                                        }} 
                                                        className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary cursor-pointer" 
                                                    />
                                                    <label htmlFor="override-rules" className="text-xs font-semibold text-text-secondary cursor-pointer">Enable Rules Signatures Engine</label>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <input 
                                                        type="checkbox" 
                                                        id="override-ml" 
                                                        checked={form.customPlanOverrides?.ml ?? false} 
                                                        onChange={e => {
                                                            set('customPlanOverrides', { ...form.customPlanOverrides, ml: e.target.checked });
                                                        }} 
                                                        className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary cursor-pointer" 
                                                    />
                                                    <label htmlFor="override-ml" className="text-xs font-semibold text-text-secondary cursor-pointer">Enable ML Detection Engine</label>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <input 
                                                        type="checkbox" 
                                                        id="override-ml-latest" 
                                                        checked={form.customPlanOverrides?.mlLatestAccess ?? false} 
                                                        onChange={e => {
                                                            set('customPlanOverrides', { ...form.customPlanOverrides, mlLatestAccess: e.target.checked });
                                                        }} 
                                                        className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary cursor-pointer" 
                                                    />
                                                    <label htmlFor="override-ml-latest" className="text-xs font-semibold text-text-secondary cursor-pointer">Allow Latest ML Version Access</label>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <input 
                                                        type="checkbox" 
                                                        id="override-cold" 
                                                        checked={form.customPlanOverrides?.coldStorageEnabled ?? false} 
                                                        onChange={e => {
                                                            set('customPlanOverrides', { ...form.customPlanOverrides, coldStorageEnabled: e.target.checked });
                                                        }} 
                                                        className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary cursor-pointer" 
                                                    />
                                                    <label htmlFor="override-cold" className="text-xs font-semibold text-text-secondary cursor-pointer">Enable Log Cold Storage</label>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Live Billing & Quota Summary Box */}
                                <div className="col-span-2 bg-gradient-to-r from-brand-navy/5 to-brand-teal/5 border border-brand-teal/20 rounded-[var(--radius-lg)] p-5 space-y-3 shadow-sm mt-4 animate-fade-in">
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-text-primary flex items-center gap-1.5 border-b border-border-subtle pb-2">
                                        <CreditCard className="w-3.5 h-3.5 text-brand-teal" /> Live Billing & Quota Summary
                                    </h4>
                                    
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                                        {/* Cost Items */}
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-text-secondary">
                                                <span>Base Subscription ({matchedPlan?.name || 'No Plan'}):</span>
                                                <span className="font-semibold text-text-primary">{basePrice} TND / {interval}</span>
                                            </div>
                                            {form.discountAmount > 0 && (
                                                <div className="flex justify-between text-status-success font-medium">
                                                    <span>Base Subscription Discount:</span>
                                                    <span>-{form.discountAmount} {form.discountType === 'percentage' ? '%' : 'TND'}</span>
                                                </div>
                                            )}
                                            {addonBreakdown.length > 0 && (
                                                <div className="space-y-1 pt-1 border-t border-border-subtle">
                                                    <span className="text-[10px] text-text-tertiary font-bold uppercase tracking-wider block">Add-ons Breakdown:</span>
                                                    {addonBreakdown.map((ab, idx) => (
                                                        <div key={idx} className="flex justify-between text-text-secondary pl-2">
                                                            <div className="flex flex-col">
                                                                <span className="font-medium text-text-primary">{ab.name}</span>
                                                                <span className="text-[10px] text-text-tertiary">{ab.details}</span>
                                                            </div>
                                                            <span className="font-semibold text-text-primary">+{ab.cost.toFixed(2)} TND</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>

                                        {/* Total Box */}
                                        <div className="flex flex-col justify-between bg-bg-primary/50 border border-border-subtle p-3 rounded h-full">
                                            <div className="space-y-1">
                                                <div className="flex justify-between text-text-tertiary">
                                                    <span>Active User Seats:</span>
                                                    <span className="font-semibold text-text-primary">{useCustomOverrides ? (form.customPlanOverrides?.maxUsers ?? form.maxUsers) : form.maxUsers} Seats</span>
                                                </div>
                                                <div className="flex justify-between text-text-tertiary">
                                                    <span>Active Protected Devices:</span>
                                                    <span className="font-semibold text-text-primary">{useCustomOverrides ? (form.customPlanOverrides?.maxSensors ?? form.maxSensors) : form.maxSensors} Devices</span>
                                                </div>
                                            </div>
                                            
                                            <div className="border-t border-border-subtle pt-2 mt-2 flex justify-between items-end">
                                                <div>
                                                    <span className="text-[10px] text-text-tertiary font-bold uppercase tracking-wider block">Estimated Total Cost</span>
                                                    <span className="text-xl font-extrabold text-brand-teal">{monthlyTotal.toFixed(2)} <span className="text-xs font-semibold text-text-tertiary">TND / mo</span></span>
                                                </div>
                                                <span className="text-[10px] text-status-success font-semibold bg-status-success/10 px-2 py-0.5 rounded border border-status-success/20">Active Contract</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </form>
                    )}

                    {/* Danger Zone Tab */}
                    {activeTab === 'danger' && client.id !== 'new' && (
                        <div className="space-y-6">
                            <div className="p-4 border border-border-strong rounded-[var(--radius-lg)] space-y-4">
                                <div>
                                    <h3 className="text-sm font-semibold text-text-primary">Toggle Access</h3>
                                    <p className="text-xs text-text-tertiary mt-1">
                                        {client.isActive 
                                            ? "Deactivating will prevent all users from logging in and sensors from syncing." 
                                            : "Activating will restore access for users and sensors."}
                                    </p>
                                </div>
                                <button 
                                    onClick={handleToggleStatus}
                                    disabled={actionLoading === 'toggle'}
                                    className="btn btn-secondary w-full justify-center"
                                >
                                    {actionLoading === 'toggle' ? 'Processing...' : (client.isActive ? 'Deactivate Client' : 'Activate Client')}
                                </button>
                            </div>

                            <div className="p-4 border border-status-danger/30 bg-status-danger/5 rounded-[var(--radius-lg)] space-y-4">
                                <div>
                                    <h3 className="text-sm font-semibold text-status-danger">Delete Client</h3>
                                    <p className="text-xs text-status-danger/80 mt-1">
                                        Permanently delete this organization, all of its users, sensors, alerts, and billing history. <strong>This cannot be undone.</strong>
                                    </p>
                                </div>
                                <button 
                                    onClick={handleDelete}
                                    disabled={actionLoading === 'delete'}
                                    className="btn btn-danger w-full justify-center"
                                >
                                    {actionLoading === 'delete' ? 'Deleting...' : 'Delete Client'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer (only for form save) */}
                {(activeTab === 'overview' || client.id === 'new') && (
                    <div className="px-6 py-4 border-t border-border-subtle bg-bg-primary shrink-0 flex justify-end gap-3">
                        <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
                        <button type="submit" form="client-form" disabled={saving} className="btn btn-primary min-w-[100px] justify-center">
                            {saving ? 'Saving...' : 'Save Changes'}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function ClientsPage() {
    const [clients, setClients] = useState<Client[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    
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
        } catch { setError('Failed to load clients.'); }
        finally { setLoading(false); }
    }, [search, filterPlan, filterStatus]);

    useEffect(() => { load(); }, [load]);

    const total = clients.length;
    const active = clients.filter(c => c.isActive).length;

    const planLabel = (p: string) => ({ starter: 'Starter', professional: 'Pro', enterprise: 'Enterprise' }[p?.toLowerCase()] || p);

    return (
        <div className="space-y-6 animate-fade-in relative">
            {/* Modal */}
            <ClientModal 
                client={selectedClient as Client} 
                onClose={() => setSelectedClient(null)} 
                onRefresh={load} 
            />

            {/* Header with Compact KPIs */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
                        Client Management
                        {!loading && (
                            <span className="text-sm font-normal text-text-tertiary bg-bg-tertiary px-2.5 py-0.5 rounded-full border border-border-medium">
                                {active} Active / {total} Total
                            </span>
                        )}
                    </h1>
                    <p className="text-text-tertiary text-sm mt-1">Manage tenant organizations, limits, and API access.</p>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={load} className="btn btn-secondary flex items-center gap-2 text-sm h-9">
                        <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                    <button onClick={() => setSelectedClient({id: 'new'})} className="btn btn-primary flex items-center gap-2 text-sm h-9">
                        <Plus className="w-3.5 h-3.5" /> New Client
                    </button>
                </div>
            </div>

            {/* Filter Bar */}
            <div className="flex flex-wrap gap-3 p-4 bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)]">
                <div className="relative flex-1 min-w-[250px] search-input">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-tertiary" />
                    <input
                        value={search} onChange={e => setSearch(e.target.value)}
                        placeholder="Search by name, slug, or email…"
                        className="w-full pl-9 h-9"
                    />
                </div>
                <select value={filterPlan} onChange={e => setFilterPlan(e.target.value)} className="h-9 min-w-[140px]">
                    <option value="">All Plans</option>
                    <option value="starter">Starter</option>
                    <option value="professional">Professional</option>
                    <option value="enterprise">Enterprise</option>
                </select>
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="h-9 min-w-[140px]">
                    <option value="">All Statuses</option>
                    <option value="true">Active</option>
                    <option value="false">Inactive</option>
                </select>
            </div>

            {/* Error Banner */}
            {error && (
                <div className="border border-border-strong bg-bg-secondary rounded-[var(--radius-md)] p-3 text-text-secondary text-sm flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-status-danger" />{error}
                    <button onClick={() => setError('')} className="ml-auto cursor-pointer text-text-tertiary hover:text-text-primary">✕</button>
                </div>
            )}

            {/* Data Table */}
            <div className="card overflow-visible">
                {loading ? (
                    <div className="flex items-center justify-center py-24 text-text-tertiary text-sm">
                        <RefreshCw className="w-5 h-5 animate-spin mr-3" /> Loading clients…
                    </div>
                ) : clients.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 text-text-tertiary">
                        <Building2 className="w-12 h-12 mb-4 opacity-20" />
                        <p className="text-base font-medium text-text-secondary">No clients found</p>
                        <p className="text-sm mt-1">Try adjusting your filters or create a new client.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table>
                            <thead>
                                <tr>
                                    {['Organisation', 'Status & Plan', 'Usage', ''].map(h => <th key={h}>{h}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {clients.map(client => (
                                    <tr 
                                        key={client.id} 
                                        onClick={() => setSelectedClient(client)}
                                        className="cursor-pointer group border-b border-border-subtle hover:bg-bg-tertiary/20 transition-colors last:border-0"
                                    >
                                        <td>
                                            <div className="font-medium text-text-primary flex items-center gap-2">
                                                {client.name}
                                            </div>
                                            <div className="text-xs text-text-tertiary font-mono mt-0.5">{client.slug}</div>
                                        </td>
                                        <td>
                                            <div className="flex flex-col gap-1.5 items-start">
                                                <Badge variant={client.isActive ? 'success' : 'default'}>
                                                    {client.isActive ? 'Active' : 'Inactive'}
                                                </Badge>
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="text-[11px] text-text-tertiary uppercase tracking-wider font-semibold">
                                                        {planLabel(client.subscriptionPlan)}
                                                    </span>
                                                    {!!client.customPlanOverrides && Object.keys(client.customPlanOverrides).length > 0 && (
                                                        <span className="text-[9px] font-bold text-brand-teal bg-brand-teal/10 px-1.5 py-0.5 rounded border border-brand-teal/20" title="Custom contract overrides active">
                                                            CUSTOM
                                                        </span>
                                                    )}
                                                    {client.addOns && Array.isArray(client.addOns) && client.addOns.length > 0 && (
                                                        <span className="text-[9px] font-bold text-brand-sage bg-brand-sage/10 px-1.5 py-0.5 rounded border border-brand-sage/20" title={`${client.addOns.length} active addons`}>
                                                            +{client.addOns.length} ADD-ONS
                                                        </span>
                                                    )}
                                                    {((client.discountAmount && client.discountAmount > 0) || (client as any).discountAmount > 0) && (
                                                        <span className="text-[9px] font-bold text-status-success bg-status-success/10 px-1.5 py-0.5 rounded border border-status-success/20" title={`Discount applied: ${client.discountAmount} ${(client.discountType === 'percentage' ? '%' : 'TND')}`}>
                                                            DISCOUNT
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </td>
                                        <td>
                                            <div className="flex flex-col gap-1 text-sm text-text-secondary">
                                                <div className="flex items-center gap-2" title="Users">
                                                    <Users className="w-3.5 h-3.5 text-text-tertiary" />
                                                    <span>{client.users?.length ?? 0} <span className="text-text-tertiary text-xs">/ {client.maxUsers}</span></span>
                                                </div>
                                                <div className="flex items-center gap-2" title="Sensors">
                                                    <Cpu className="w-3.5 h-3.5 text-text-tertiary" />
                                                    <span>{client.sensors?.filter(s => s.status !== 'decommissioned').length ?? 0} <span className="text-text-tertiary text-xs">/ {client.maxSensors}</span></span>
                                                </div>
                                            </div>
                                        </td>
                                        <td>
                                            <button 
                                                className="p-1.5 text-text-tertiary hover:text-text-primary rounded-[var(--radius-sm)] transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                                                onClick={(e) => { e.stopPropagation(); setSelectedClient(client); }}
                                                title="View Details"
                                            >
                                                <ChevronRight className="w-4 h-4" />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
