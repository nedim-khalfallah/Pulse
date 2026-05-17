'use client';

import { useEffect, useState } from 'react';
import { DollarSign, Wallet, TrendingUp, Users, Loader2, Plus, Settings, FileText, CheckCircle2, XCircle, CreditCard, X, Trash2 } from 'lucide-react';
import { financeService } from '@/lib/api-services';

export default function FinancePage() {
    const [stats, setStats] = useState<any>(null);
    const [plans, setPlans] = useState<any[]>([]);
    const [addons, setAddons] = useState<any[]>([]);
    const [invoices, setInvoices] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState<'overview' | 'plans' | 'billing' | 'settings'>('overview');

    // Modals
    const [selectedPlan, setSelectedPlan] = useState<any>(null);
    const [modalMode, setModalMode] = useState<'limits' | 'price' | 'create' | null>(null);

    // Addon Modals
    const [selectedAddon, setSelectedAddon] = useState<any>(null);
    const [addonModalMode, setAddonModalMode] = useState<'create' | 'edit' | null>(null);

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [statsData, plansData, addonsData, invoicesData] = await Promise.all([
                financeService.getStats(),
                financeService.getPlans(),
                financeService.getAddons(),
                financeService.getInvoices()
            ]);
            setStats(statsData);
            setPlans(plansData);
            setAddons(addonsData);
            setInvoices(invoicesData);
        } catch (error) {
            console.error('Failed to fetch finance data:', error);
        } finally {
            setLoading(false);
        }
    };

    // Form handlers
    const handleCreatePlan = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        const name = formData.get('name') as string;
        const price = parseFloat(formData.get('price') as string);
        const interval = formData.get('interval') as string;
        const sensors = parseInt(formData.get('sensors') as string);
        const users = parseInt(formData.get('users') as string);
        const color = formData.get('color') as string;
        const ml = formData.get('ml') === 'on';
        const rules = formData.get('rules') === 'on';
        const logVisibilityPeriodDays = parseInt(formData.get('logVisibilityPeriodDays') as string);
        const coldStorageEnabled = formData.get('coldStorageEnabled') === 'on';
        const mlLatestAccess = formData.get('mlLatestAccess') === 'on';
        const maxAgentVersion = formData.get('maxAgentVersion') as string || 'latest';

        try {
            await financeService.createPlan({ name, price, interval, sensors, users, color, ml, rules, logVisibilityPeriodDays, coldStorageEnabled, mlLatestAccess, maxAgentVersion });
            setModalMode(null);
            fetchData();
        } catch (err) {
            console.error('Failed to create pricing plan:', err);
        }
    };

    const handleSaveLimits = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        const sensors = parseInt(formData.get('sensors') as string);
        const users = parseInt(formData.get('users') as string);
        const ml = formData.get('ml') === 'on';
        const rules = formData.get('rules') === 'on';
        const logVisibilityPeriodDays = parseInt(formData.get('logVisibilityPeriodDays') as string);
        const coldStorageEnabled = formData.get('coldStorageEnabled') === 'on';
        const mlLatestAccess = formData.get('mlLatestAccess') === 'on';
        const maxAgentVersion = formData.get('maxAgentVersion') as string || 'latest';

        try {
            await financeService.updatePlan(selectedPlan.id, { sensors, users, ml, rules, logVisibilityPeriodDays, coldStorageEnabled, mlLatestAccess, maxAgentVersion });
            setModalMode(null);
            fetchData();
        } catch (err) {
            console.error('Failed to update plan limits:', err);
        }
    };

    const handleChangePrice = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        const price = parseFloat(formData.get('price') as string);
        const interval = formData.get('interval') as string;

        try {
            await financeService.updatePlan(selectedPlan.id, { price, interval });
            setModalMode(null);
            fetchData();
        } catch (err) {
            console.error('Failed to update pricing:', err);
        }
    };

    const handleDeletePlan = async (id: number) => {
        if (!window.confirm('Are you sure you want to permanently delete this pricing plan?')) return;
        try {
            await financeService.deletePlan(id);
            fetchData();
        } catch (err) {
            console.error('Failed to delete pricing plan:', err);
        }
    };

    // Addon CRUD Form handlers
    const handleCreateAddon = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        const name = formData.get('name') as string;
        const key = formData.get('key') as string;
        const price = parseFloat(formData.get('price') as string);
        const interval = formData.get('interval') as string || 'mo';

        try {
            await financeService.createAddon({ name, key, price, interval });
            setAddonModalMode(null);
            fetchData();
        } catch (err) {
            console.error('Failed to create addon:', err);
        }
    };

    const handleEditAddon = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        const name = formData.get('name') as string;
        const price = parseFloat(formData.get('price') as string);
        const interval = formData.get('interval') as string || 'mo';

        try {
            await financeService.updateAddon(selectedAddon.id, { name, price, interval });
            setAddonModalMode(null);
            fetchData();
        } catch (err) {
            console.error('Failed to update addon:', err);
        }
    };

    const handleDeleteAddon = async (id: number) => {
        if (!window.confirm('Are you sure you want to permanently delete this add-on?')) return;
        try {
            await financeService.deleteAddon(id);
            fetchData();
        } catch (err) {
            console.error('Failed to delete addon:', err);
        }
    };

    // Colors mapped strictly to VetraGuard Brand Palette
    const getBarColor = (name: string) => {
        switch (name.toLowerCase()) {
            case 'starter': return 'bg-brand-sage';       // #67C090
            case 'professional': return 'bg-brand-teal';  // #215B63
            case 'enterprise': return 'bg-brand-navy';    // #124170
            case 'addons': return 'bg-status-warning';    // Orange
            default: return 'bg-text-secondary';
        }
    };

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center h-full pt-32">
                <Loader2 className="w-8 h-8 animate-spin text-text-tertiary mb-4" />
                <div className="text-lg font-medium text-text-secondary">Loading financial data...</div>
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-fade-in relative">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
                        Financial Dashboard
                    </h1>
                    <p className="text-text-tertiary text-sm mt-1">Revenue tracking, subscription overview, and plan distribution.</p>
                </div>
                {activeTab === 'plans' && (
                    <button 
                        onClick={() => setModalMode('create')}
                        className="btn btn-primary flex items-center gap-2 cursor-pointer"
                    >
                        <Plus className="w-4 h-4" /> Create New Plan
                    </button>
                )}
            </div>

            {/* Tabs */}
            <div className="flex gap-6 border-b border-border-subtle">
                {[
                    { id: 'overview', label: 'Revenue Overview', icon: TrendingUp },
                    { id: 'plans', label: 'Plan Management', icon: Wallet },
                    { id: 'billing', label: 'Billing History', icon: FileText },
                    { id: 'settings', label: 'Gateway Settings', icon: Settings }
                ].map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id as any)}
                        className={`flex items-center gap-2 pb-3 px-1 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
                            activeTab === tab.id
                                ? 'border-text-primary text-text-primary'
                                : 'border-transparent text-text-tertiary hover:text-text-secondary'
                        }`}
                    >
                        <tab.icon className="w-4 h-4" />
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* TAB CONTENT: Overview (Dynamic Functionality) */}
            {activeTab === 'overview' && (
                <div className="space-y-6 animate-fade-in">
                    {/* KPI Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        {/* ARR */}
                        <div className="card p-6 flex items-center justify-between hover:-translate-y-1 hover:shadow-md transition-all duration-200 group">
                            <div>
                                <p className="text-text-tertiary text-xs uppercase tracking-wider font-semibold">Annual Recurring Revenue</p>
                                <p className="text-3xl font-bold text-text-primary mt-2">
                                    {stats?.totalRevenue?.toLocaleString()} <span className="text-sm font-normal text-text-secondary">{stats?.currency}</span>
                                </p>
                            </div>
                            <div className="p-3 bg-status-success/10 rounded-[var(--radius-lg)] border border-status-success/20 group-hover:bg-status-success/20 transition-colors">
                                <DollarSign className="w-6 h-6 text-status-success" />
                            </div>
                        </div>

                        {/* Avg Revenue Per User */}
                        <div className="card p-6 flex items-center justify-between hover:-translate-y-1 hover:shadow-md transition-all duration-200 group">
                            <div>
                                <p className="text-text-tertiary text-xs uppercase tracking-wider font-semibold">Avg. Revenue Per User</p>
                                <p className="text-3xl font-bold text-text-primary mt-2">
                                    {stats?.averageRevenuePerUser?.toLocaleString()} <span className="text-sm font-normal text-text-secondary">{stats?.currency}</span>
                                </p>
                            </div>
                            <div className="p-3 bg-brand-sage/10 rounded-[var(--radius-lg)] border border-brand-sage/20 group-hover:bg-brand-sage/20 transition-colors">
                                <TrendingUp className="w-6 h-6 text-brand-sage" />
                            </div>
                        </div>

                        {/* Active Subscriptions */}
                        <div className="card p-6 flex items-center justify-between hover:-translate-y-1 hover:shadow-md transition-all duration-200 group">
                            <div>
                                <p className="text-text-tertiary text-xs uppercase tracking-wider font-semibold">Active Subscriptions</p>
                                <p className="text-3xl font-bold text-text-primary mt-2">{stats?.totalClients}</p>
                            </div>
                            <div className="p-3 bg-brand-teal/10 rounded-[var(--radius-lg)] border border-brand-teal/20 group-hover:bg-brand-teal/20 transition-colors">
                                <Users className="w-6 h-6 text-brand-teal" />
                            </div>
                        </div>
                    </div>

                    {/* Revenue Breakdown */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Plan Distribution */}
                        <div className="card p-6 hover:-translate-y-1 hover:shadow-md transition-all duration-200">
                            <div className="flex items-center gap-2 mb-6">
                                <Wallet className="w-5 h-5 text-status-success" />
                                <h2 className="text-base font-bold text-text-primary">Revenue by Plan</h2>
                            </div>
                            <div className="space-y-6">
                                {stats?.revenueByPlan && Object.entries(stats.revenueByPlan).map(([plan, revenue]: [string, any]) => (
                                    <div key={plan}>
                                        <div className="flex justify-between items-end mb-2">
                                            <span className="font-semibold text-sm text-text-primary capitalize">{plan}</span>
                                            <span className="text-sm font-mono text-text-secondary font-medium">
                                                {revenue.toLocaleString()} {stats.currency}
                                            </span>
                                        </div>
                                        <div className="w-full h-2.5 bg-bg-tertiary rounded-full overflow-hidden shadow-inner border border-border-subtle">
                                            <div
                                                className={`h-full rounded-full transition-all duration-1000 ease-out ${getBarColor(plan)}`}
                                                style={{ width: `${stats.totalRevenue > 0 ? (revenue / stats.totalRevenue) * 100 : 0}%` }}
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Plan Counts */}
                        <div className="card p-6 hover:-translate-y-1 hover:shadow-md transition-all duration-200">
                            <div className="flex items-center gap-2 mb-6">
                                <Users className="w-5 h-5 text-brand-teal" />
                                <h2 className="text-base font-bold text-text-primary">Subscription Distribution</h2>
                            </div>
                            <div className="space-y-6">
                                {stats?.planDistribution && stats.planDistribution.map((item: any) => (
                                    <div key={item.name}>
                                        <div className="flex justify-between items-end mb-2">
                                            <span className="font-semibold text-sm text-text-primary capitalize">{item.name}</span>
                                            <span className="text-sm font-mono text-text-secondary font-medium">
                                                {item.value} Clients
                                            </span>
                                        </div>
                                        <div className="w-full h-2.5 bg-bg-tertiary rounded-full overflow-hidden shadow-inner border border-border-subtle">
                                            <div
                                                className={`h-full rounded-full transition-all duration-1000 ease-out ${getBarColor(item.name)}`}
                                                style={{ width: `${stats.totalClients > 0 ? (item.value / stats.totalClients) * 100 : 0}%` }}
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB CONTENT: Plan Management (Dynamic CRUD) */}
            {activeTab === 'plans' && (
                <div className="space-y-10 animate-fade-in">
                    {/* Subscription Tiers */}
                    <div>
                        <div className="flex justify-between items-center mb-6">
                            <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                                <Wallet className="w-4 h-4 text-brand-sage" /> Subscription Tiers
                            </h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                            {plans.map(plan => (
                                <div key={plan.id} className="card p-6 hover:-translate-y-1 hover:shadow-md transition-all duration-200 flex flex-col relative overflow-hidden group">
                                    <div className="flex justify-between items-start mb-4">
                                        <div>
                                            <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider mb-2 border ${plan.color || 'text-text-secondary bg-bg-tertiary border-border-medium'}`}>
                                                {plan.name}
                                            </span>
                                            <h3 className="text-3xl font-bold text-text-primary">{plan.price} <span className="text-sm font-normal text-text-tertiary">TND/{plan.interval}</span></h3>
                                        </div>
                                        <span className={`px-2 py-1 text-xs font-semibold rounded ${plan.status === 'active' ? 'bg-status-success/10 text-status-success' : 'bg-bg-tertiary text-text-secondary'}`}>
                                            {plan.status === 'active' ? 'Active' : 'Legacy'}
                                        </span>
                                    </div>

                                    <div className="flex-1 space-y-3.5 my-6 text-xs font-medium">
                                        <div className="flex items-center justify-between py-2 border-b border-border-subtle">
                                            <span className="text-text-secondary">Protected Devices</span>
                                            <span className="font-semibold text-text-primary">
                                                {plan.sensors >= 9999 ? 'Unlimited' : `${plan.sensors} Devices`}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 border-b border-border-subtle">
                                            <span className="text-text-secondary">Analyst Seats</span>
                                            <span className="font-semibold text-text-primary">
                                                {plan.users >= 9999 ? 'Unlimited' : `${plan.users} Seats`}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 border-b border-border-subtle">
                                            <span className="text-text-secondary">Rules Signatures Engine</span>
                                            {plan.rules ? <CheckCircle2 className="w-4 h-4 text-status-success" /> : <XCircle className="w-4 h-4 text-text-tertiary" />}
                                        </div>
                                        <div className="flex items-center justify-between py-2 border-b border-border-subtle">
                                            <span className="text-text-secondary">ML Detection Engine</span>
                                            {plan.ml ? <CheckCircle2 className="w-4 h-4 text-status-success" /> : <XCircle className="w-4 h-4 text-text-tertiary" />}
                                        </div>
                                        <div className="flex items-center justify-between py-2 border-b border-border-subtle">
                                            <span className="text-text-secondary">ML Latest Updates</span>
                                            {plan.mlLatestAccess ? <CheckCircle2 className="w-4 h-4 text-status-success" /> : <XCircle className="w-4 h-4 text-text-tertiary" />}
                                        </div>
                                        <div className="flex items-center justify-between py-2 border-b border-border-subtle">
                                            <span className="text-text-secondary">Log Active Visibility</span>
                                            <span className="font-semibold text-text-primary">{plan.logVisibilityPeriodDays} Days</span>
                                        </div>
                                        <div className="flex items-center justify-between py-2 border-b border-border-subtle">
                                            <span className="text-text-secondary">Log Cold Storage</span>
                                            {plan.coldStorageEnabled ? <CheckCircle2 className="w-4 h-4 text-status-success" /> : <XCircle className="w-4 h-4 text-text-tertiary" />}
                                        </div>
                                        <div className="flex items-center justify-between py-2 border-b border-border-subtle">
                                            <span className="text-text-secondary">Max Agent Version</span>
                                            <span className="font-mono text-[10px] bg-bg-tertiary border border-border-medium px-2 py-0.5 rounded font-semibold text-text-primary uppercase tracking-wide">{plan.maxAgentVersion || 'latest'}</span>
                                        </div>
                                    </div>

                                    <div className="mt-auto space-y-3">
                                        <div className="grid grid-cols-2 gap-2">
                                            <button 
                                                onClick={() => { setSelectedPlan(plan); setModalMode('limits'); }} 
                                                className="btn btn-secondary w-full cursor-pointer"
                                            >
                                                Edit Limits
                                            </button>
                                            <button 
                                                onClick={() => { setSelectedPlan(plan); setModalMode('price'); }} 
                                                className="btn btn-secondary w-full cursor-pointer"
                                            >
                                                Change Price
                                            </button>
                                        </div>
                                        <button
                                            onClick={() => handleDeletePlan(plan.id)}
                                            className="btn flex items-center justify-center gap-1.5 w-full bg-status-danger/5 hover:bg-status-danger/15 text-status-danger hover:text-status-danger text-xs font-semibold py-2 rounded-[var(--radius-md)] border border-status-danger/10 cursor-pointer transition-colors"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" /> Delete Plan
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Dynamic Add-ons Management */}
                    <div className="border-t border-border-subtle pt-10">
                        <div className="flex justify-between items-center mb-6">
                            <div>
                                <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                                    <Settings className="w-4 h-4 text-brand-teal" /> Optional SaaS Add-ons
                                </h2>
                                <p className="text-text-tertiary text-xs mt-1">Configure global pricing keys for extra analyst seats, cold storage, or devices.</p>
                            </div>
                            <button 
                                onClick={() => { setSelectedAddon(null); setAddonModalMode('create'); }}
                                className="btn btn-secondary flex items-center gap-2 text-xs font-semibold py-2 px-3 border border-border-medium bg-bg-primary hover:bg-bg-tertiary rounded-[var(--radius-md)] cursor-pointer"
                            >
                                <Plus className="w-4 h-4 text-brand-teal" /> Create Add-on
                            </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                            {addons.map(addon => (
                                <div key={addon.id} className="card p-5 flex flex-col justify-between hover:-translate-y-1 hover:shadow-md transition-all duration-200 relative group overflow-hidden border border-border-medium bg-bg-secondary">
                                    <div>
                                        <div className="flex justify-between items-start mb-3">
                                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border border-brand-teal/20 text-brand-teal bg-brand-teal/5 font-mono">
                                                {addon.key}
                                            </span>
                                            <span className="text-[10px] text-text-tertiary uppercase font-bold tracking-wider">{addon.interval === 'mo' ? 'Monthly' : 'Yearly'}</span>
                                        </div>
                                        <h3 className="text-base font-bold text-text-primary group-hover:text-brand-teal transition-colors">{addon.name}</h3>
                                        <p className="text-2xl font-bold text-text-primary mt-3 mb-1 font-mono">
                                            {addon.price} <span className="text-xs font-normal text-text-tertiary">TND / {addon.interval}</span>
                                        </p>
                                    </div>
                                    <div className="flex gap-2 mt-6 pt-4 border-t border-border-subtle">
                                        <button 
                                            onClick={() => { setSelectedAddon(addon); setAddonModalMode('edit'); }}
                                            className="btn btn-secondary w-full text-xs font-semibold py-2 rounded-[var(--radius-md)] cursor-pointer bg-bg-primary border border-border-medium hover:bg-bg-tertiary"
                                        >
                                            Edit Add-on
                                        </button>
                                        <button 
                                            onClick={() => handleDeleteAddon(addon.id)}
                                            className="p-2 bg-status-danger/5 hover:bg-status-danger/10 text-status-danger hover:text-status-danger rounded-[var(--radius-md)] border border-status-danger/10 transition-colors cursor-pointer"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* TAB CONTENT: Billing History */}
            {activeTab === 'billing' && (
                <div className="card overflow-hidden animate-fade-in">
                    {invoices.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 text-center text-text-tertiary">
                            <FileText className="w-12 h-12 text-text-tertiary/40 mb-3 animate-pulse" />
                            <p className="font-semibold text-sm">No billing history available</p>
                            <p className="text-xs text-text-tertiary mt-1">Configure active clients and plans to start generating invoices automatically.</p>
                        </div>
                    ) : (
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr>
                                    <th>Invoice ID</th>
                                    <th>Organization</th>
                                    <th>Date</th>
                                    <th>Plan</th>
                                    <th>Amount</th>
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {invoices.map((inv) => (
                                    <tr key={inv.id} className="hover:bg-bg-tertiary/50 transition-colors group border-b border-border-subtle last:border-0">
                                        <td>
                                            <span className="text-[11px] font-mono font-semibold text-text-secondary bg-bg-tertiary px-2 py-1 rounded border border-border-medium tracking-wide">
                                                {inv.id}
                                            </span>
                                        </td>
                                        <td className="text-sm font-semibold text-text-primary">
                                            {inv.client}
                                            <span className="block text-[10px] text-text-tertiary font-mono lowercase mt-0.5">{inv.clientSubdomain}.vetraguard.com</span>
                                        </td>
                                        <td className="text-xs text-text-secondary font-mono">
                                            {new Date(inv.date).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
                                        </td>
                                        <td>
                                            <span className="text-xs font-semibold text-brand-teal bg-brand-teal/5 border border-brand-teal/10 px-2 py-0.5 rounded capitalize">
                                                {inv.planName}
                                            </span>
                                        </td>
                                        <td className="text-sm font-bold text-text-primary">
                                            {inv.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TND
                                        </td>
                                        <td>
                                            <span className={`px-2 py-0.5 rounded text-xs font-semibold inline-flex items-center gap-1.5 
                                                ${inv.status === 'paid' ? 'text-status-success bg-status-success/10 border border-status-success/20' : 
                                                  inv.status === 'failed' ? 'text-status-danger bg-status-danger/10 border border-status-danger/20' : 
                                                  'text-status-warning bg-status-warning/10 border border-status-warning/20'}`}
                                            >
                                                {inv.status.toUpperCase()}
                                            </span>
                                        </td>
                                        <td>
                                            <div className="flex gap-2">
                                                <button className="text-xs font-semibold text-brand-teal hover:underline cursor-pointer bg-transparent border-0">Download PDF</button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}

            {/* TAB CONTENT: Settings */}
            {activeTab === 'settings' && (
                <div className="max-w-3xl animate-fade-in">
                    <div className="card p-6">
                        <div className="flex items-center gap-3 mb-6">
                            <div className="w-10 h-10 rounded-lg bg-indigo-500/10 flex items-center justify-center border border-indigo-500/20">
                                <CreditCard className="w-5 h-5 text-indigo-500" />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold text-text-primary">Payment Gateway Integration</h2>
                                <p className="text-sm text-text-secondary">Configure Stripe API keys for automated billing.</p>
                            </div>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Stripe Publishable Key</label>
                                <input type="password" value="pk_test_51NxXXXXXXXXXXXXXXX" readOnly className="w-full font-mono text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Stripe Secret Key</label>
                                <input type="password" value="sk_test_51NxXXXXXXXXXXXXXXX" readOnly className="w-full font-mono text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Webhook Secret</label>
                                <input type="password" value="whsec_XXXXXXXXXXXXXXXXXX" readOnly className="w-full font-mono text-sm" />
                            </div>
                            <div className="pt-4 flex gap-3">
                                <button className="btn btn-primary cursor-pointer">Save API Keys</button>
                                <button className="btn btn-secondary cursor-pointer">Test Connection</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Create Plan Modal */}
            {modalMode === 'create' && (
                <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <form onSubmit={handleCreatePlan} className="relative w-full max-w-md bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] flex flex-col shadow-2xl animate-fade-in overflow-hidden">
                        <div className="px-6 py-5 border-b border-border-subtle bg-bg-primary">
                            <div className="flex justify-between items-center">
                                <h2 className="text-xl font-bold text-text-primary">Create New Plan</h2>
                                <button type="button" onClick={() => setModalMode(null)} className="p-2 -mr-2 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-full transition-colors cursor-pointer">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>
                        <div className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Plan Name</label>
                                <input type="text" name="name" required placeholder="e.g. Professional Plus" className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2" />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Price (TND)</label>
                                    <input type="number" name="price" required min="0" placeholder="299" className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2" />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Interval</label>
                                    <select name="interval" className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2">
                                        <option value="mo">Monthly (/mo)</option>
                                        <option value="6mo">6 Months (/6mo)</option>
                                        <option value="yr">Yearly (/yr)</option>
                                    </select>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Sensor Limit</label>
                                    <input type="number" name="sensors" required defaultValue={10} className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2" />
                                    <p className="text-[9px] text-text-tertiary mt-1">Use 9999 for Unlimited.</p>
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Analyst Seats</label>
                                    <input type="number" name="users" required defaultValue={5} className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2" />
                                    <p className="text-[9px] text-text-tertiary mt-1">Use 9999 for Unlimited.</p>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Log Visibility (Days)</label>
                                    <select name="logVisibilityPeriodDays" className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2">
                                        <option value="30">30 Days</option>
                                        <option value="90">90 Days</option>
                                        <option value="180">180 Days</option>
                                        <option value="365">365 Days</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Max Agent Version</label>
                                    <input type="text" name="maxAgentVersion" required defaultValue="latest" className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2" />
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Theme Color</label>
                                <select name="color" className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2">
                                    <option value="text-brand-sage bg-brand-sage/10 border-brand-sage/20">Brand Sage (Green)</option>
                                    <option value="text-brand-teal bg-brand-teal/10 border-brand-teal/20">Brand Teal (Deep Teal)</option>
                                    <option value="text-brand-navy bg-brand-navy/10 border-brand-navy/20">Brand Navy (Navy Blue)</option>
                                    <option value="text-text-secondary bg-bg-tertiary border-border-medium">Legacy Gray</option>
                                </select>
                            </div>
                            <div className="space-y-2 pt-2">
                                <div className="flex items-center gap-2">
                                    <input type="checkbox" name="rules" id="rules-new" defaultChecked className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary" />
                                    <label htmlFor="rules-new" className="text-sm font-medium text-text-secondary cursor-pointer">Enable Rules Signatures Engine</label>
                                </div>
                                <div className="flex items-center gap-2">
                                    <input type="checkbox" name="ml" id="ml-new" className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary" />
                                    <label htmlFor="ml-new" className="text-sm font-medium text-text-secondary cursor-pointer">Enable ML Detection Engine</label>
                                </div>
                                <div className="flex items-center gap-2">
                                    <input type="checkbox" name="mlLatestAccess" id="ml-latest-new" className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary" />
                                    <label htmlFor="ml-latest-new" className="text-sm font-medium text-text-secondary cursor-pointer">Allow Latest ML Version Access</label>
                                </div>
                                <div className="flex items-center gap-2">
                                    <input type="checkbox" name="coldStorageEnabled" id="cold-new" className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary" />
                                    <label htmlFor="cold-new" className="text-sm font-medium text-text-secondary cursor-pointer">Enable Log Cold Storage</label>
                                </div>
                            </div>
                        </div>
                        <div className="px-6 py-4 border-t border-border-subtle bg-bg-primary flex justify-end gap-3">
                            <button type="button" onClick={() => setModalMode(null)} className="btn btn-secondary cursor-pointer">Cancel</button>
                            <button type="submit" className="btn btn-primary cursor-pointer">Create Plan</button>
                        </div>
                    </form>
                </div>
            )}

            {/* Edit Limits Modal */}
            {modalMode === 'limits' && selectedPlan && (
                <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <form onSubmit={handleSaveLimits} className="relative w-full max-w-md bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] flex flex-col shadow-2xl animate-fade-in overflow-hidden">
                        <div className="px-6 py-5 border-b border-border-subtle bg-bg-primary">
                            <div className="flex justify-between items-center">
                                <h2 className="text-xl font-bold text-text-primary">Edit Plan Limits: {selectedPlan.name}</h2>
                                <button type="button" onClick={() => setModalMode(null)} className="p-2 -mr-2 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-full transition-colors cursor-pointer">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>
                        <div className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Sensor Limit</label>
                                <input type="number" name="sensors" defaultValue={selectedPlan.sensors} className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2" />
                                <p className="text-[10px] text-text-tertiary mt-1">Use 9999 for Unlimited.</p>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Analyst Seats</label>
                                <input type="number" name="users" defaultValue={selectedPlan.users} className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2" />
                                <p className="text-[10px] text-text-tertiary mt-1">Use 9999 for Unlimited.</p>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Log Visibility (Days)</label>
                                    <select name="logVisibilityPeriodDays" defaultValue={selectedPlan.logVisibilityPeriodDays || 30} className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2">
                                        <option value="30">30 Days</option>
                                        <option value="90">90 Days</option>
                                        <option value="180">180 Days</option>
                                        <option value="365">365 Days</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Max Agent Version</label>
                                    <input type="text" name="maxAgentVersion" required defaultValue={selectedPlan.maxAgentVersion || "latest"} className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2" />
                                </div>
                            </div>
                            <div className="space-y-2 pt-2">
                                <div className="flex items-center gap-2">
                                    <input type="checkbox" name="rules" id="rules-edit" defaultChecked={selectedPlan.rules ?? true} className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary" />
                                    <label htmlFor="rules-edit" className="text-sm font-medium text-text-secondary cursor-pointer">Enable Rules Signatures Engine</label>
                                </div>
                                <div className="flex items-center gap-2">
                                    <input type="checkbox" name="ml" id="ml-edit" defaultChecked={selectedPlan.ml} className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary" />
                                    <label htmlFor="ml-edit" className="text-sm font-medium text-text-secondary cursor-pointer">Enable ML Detection Engine</label>
                                </div>
                                <div className="flex items-center gap-2">
                                    <input type="checkbox" name="mlLatestAccess" id="ml-latest-edit" defaultChecked={selectedPlan.mlLatestAccess ?? false} className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary" />
                                    <label htmlFor="ml-latest-edit" className="text-sm font-medium text-text-secondary cursor-pointer">Allow Latest ML Version Access</label>
                                </div>
                                <div className="flex items-center gap-2">
                                    <input type="checkbox" name="coldStorageEnabled" id="cold-edit" defaultChecked={selectedPlan.coldStorageEnabled ?? false} className="w-4 h-4 rounded border-border-strong text-brand-teal focus:ring-brand-teal/30 bg-bg-primary" />
                                    <label htmlFor="cold-edit" className="text-sm font-medium text-text-secondary cursor-pointer">Enable Log Cold Storage</label>
                                </div>
                            </div>
                        </div>
                        <div className="px-6 py-4 border-t border-border-subtle bg-bg-primary flex justify-end gap-3">
                            <button type="button" onClick={() => setModalMode(null)} className="btn btn-secondary cursor-pointer">Cancel</button>
                            <button type="submit" className="btn btn-primary cursor-pointer">Save Limits</button>
                        </div>
                    </form>
                </div>
            )}

            {/* Change Price Modal */}
            {modalMode === 'price' && selectedPlan && (
                <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <form onSubmit={handleChangePrice} className="relative w-full max-w-md bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] flex flex-col shadow-2xl animate-fade-in overflow-hidden">
                        <div className="px-6 py-5 border-b border-border-subtle bg-bg-primary">
                            <div className="flex justify-between items-center">
                                <h2 className="text-xl font-bold text-text-primary">Change Price: {selectedPlan.name}</h2>
                                <button type="button" onClick={() => setModalMode(null)} className="p-2 -mr-2 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-full transition-colors cursor-pointer">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>
                        <div className="p-6 space-y-4">
                            <div className="bg-status-warning/10 border border-status-warning/20 p-3 rounded-[var(--radius-md)] mb-4">
                                <p className="text-xs text-status-warning font-medium">Changing the price will only affect new subscribers. Existing subscriptions will remain at their current locked rate.</p>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Price (TND)</label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary text-sm font-bold">TND</span>
                                    <input type="number" name="price" defaultValue={selectedPlan.price} className="w-full pl-12 bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] py-2" />
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2">Billing Interval</label>
                                <select name="interval" defaultValue={selectedPlan.interval} className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2">
                                    <option value="mo">Monthly (/mo)</option>
                                    <option value="6mo">6 Months (/6mo)</option>
                                    <option value="yr">Yearly (/yr)</option>
                                </select>
                            </div>
                        </div>
                        <div className="px-6 py-4 border-t border-border-subtle bg-bg-primary flex justify-end gap-3">
                            <button type="button" onClick={() => setModalMode(null)} className="btn btn-secondary cursor-pointer">Cancel</button>
                            <button type="submit" className="btn btn-primary cursor-pointer">Update Pricing</button>
                        </div>
                    </form>
                </div>
            )}

            {/* Create/Edit Add-on Modal */}
            {addonModalMode && (
                <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
                    <form 
                        onSubmit={addonModalMode === 'create' ? handleCreateAddon : handleEditAddon} 
                        className="relative w-full max-w-md bg-bg-secondary border border-border-medium rounded-[var(--radius-lg)] flex flex-col shadow-2xl overflow-hidden"
                    >
                        <div className="px-6 py-5 border-b border-border-subtle bg-bg-primary">
                            <div className="flex justify-between items-center">
                                <h2 className="text-xl font-bold text-text-primary">
                                    {addonModalMode === 'create' ? 'Create SaaS Add-on' : `Edit Add-on: ${selectedAddon?.name}`}
                                </h2>
                                <button type="button" onClick={() => setAddonModalMode(null)} className="p-2 -mr-2 text-text-tertiary hover:text-text-primary hover:bg-bg-tertiary rounded-full transition-colors cursor-pointer">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>
                        <div className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2 font-semibold">Add-on Display Name</label>
                                <input type="text" name="name" required defaultValue={addonModalMode === 'edit' ? selectedAddon?.name : ''} placeholder="e.g. Additional Device Limit" className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2 font-semibold">Unique API Key Name</label>
                                <input 
                                    type="text" 
                                    name="key" 
                                    required 
                                    defaultValue={addonModalMode === 'edit' ? selectedAddon?.key : ''} 
                                    disabled={addonModalMode === 'edit'}
                                    placeholder="e.g. extra-device" 
                                    className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2 font-mono text-sm" 
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2 font-semibold">Price (TND)</label>
                                    <input type="number" step="0.01" name="price" required defaultValue={addonModalMode === 'edit' ? selectedAddon?.price : 15} min="0" className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2" />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-text-tertiary uppercase tracking-wider mb-2 font-semibold">Billing Frequency</label>
                                    <select name="interval" defaultValue={addonModalMode === 'edit' ? selectedAddon?.interval : 'mo'} className="w-full bg-bg-primary text-text-primary border-border-medium rounded-[var(--radius-md)] px-3 py-2">
                                        <option value="mo">Monthly</option>
                                        <option value="yr">Yearly</option>
                                    </select>
                                </div>
                            </div>
                        </div>
                        <div className="px-6 py-4 border-t border-border-subtle bg-bg-primary flex justify-end gap-3">
                            <button type="button" onClick={() => setAddonModalMode(null)} className="btn btn-secondary cursor-pointer">Cancel</button>
                            <button type="submit" className="btn btn-primary cursor-pointer">
                                {addonModalMode === 'create' ? 'Create Add-on' : 'Save Changes'}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
