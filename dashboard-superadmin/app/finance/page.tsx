'use client';

import { useEffect, useState } from 'react';
import { DollarSign, Wallet, TrendingUp, Users } from 'lucide-react';
import { financeService } from '@/lib/api-services';

export default function FinancePage() {
    const [stats, setStats] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        setLoading(true);
        try {
            const data = await financeService.getStats();
            setStats(data);
        } catch (error) {
            console.error('Failed to fetch finance data:', error);
        } finally {
            setLoading(false);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full">
                <div className="text-lg text-text-secondary animate-pulse">Loading financial data...</div>
            </div>
        );
    }

    // Colors for the bar chart simulation
    const getBarColor = (name: string) => {
        switch (name.toLowerCase()) {
            case 'starter': return 'bg-status-success';
            case 'professional': return 'bg-status-warning';
            case 'enterprise': return 'bg-status-critical';
            default: return 'bg-text-secondary';
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-bold text-text-primary">Financial Dashboard</h1>
                <p className="text-text-secondary mt-1">Revenue tracking and subscription overview</p>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="card p-6 flex items-center justify-between">
                    <div>
                        <p className="text-text-secondary text-sm font-medium">Annual Recurring Revenue (ARR)</p>
                        <p className="text-3xl font-bold text-text-primary mt-1">
                            {stats?.totalRevenue.toLocaleString()} <span className="text-sm font-normal text-text-secondary">{stats?.currency}</span>
                        </p>
                    </div>
                    <div className="p-3 bg-bg-elevated rounded-lg border border-border-medium">
                        <DollarSign className="w-6 h-6 text-status-success" />
                    </div>
                </div>

                <div className="card p-6 flex items-center justify-between">
                    <div>
                        <p className="text-text-secondary text-sm font-medium">Avg. Revenue Per User</p>
                        <p className="text-3xl font-bold text-text-primary mt-1">
                            {stats?.averageRevenuePerUser.toLocaleString()} <span className="text-sm font-normal text-text-secondary">{stats?.currency}</span>
                        </p>
                    </div>
                    <div className="p-3 bg-bg-elevated rounded-lg border border-border-medium">
                        <TrendingUp className="w-6 h-6 text-status-warning" />
                    </div>
                </div>

                <div className="card p-6 flex items-center justify-between">
                    <div>
                        <p className="text-text-secondary text-sm font-medium">Active Subscriptions</p>
                        <p className="text-3xl font-bold text-text-primary mt-1">{stats?.totalClients}</p>
                    </div>
                    <div className="p-3 bg-bg-elevated rounded-lg border border-border-medium">
                        <Users className="w-6 h-6 text-text-primary" />
                    </div>
                </div>
            </div>

            {/* Revenue Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Plan Distribution */}
                <div className="card p-6">
                    <h2 className="text-lg font-bold text-text-primary mb-6">Revenue by Plan</h2>
                    <div className="space-y-6">
                        {stats?.revenueByPlan && Object.entries(stats.revenueByPlan).map(([plan, revenue]: [string, any]) => (
                            <div key={plan}>
                                <div className="flex justify-between items-end mb-1">
                                    <span className="font-medium text-text-primary">{plan}</span>
                                    <span className="text-sm text-text-secondary">
                                        {revenue.toLocaleString()} {stats.currency}
                                    </span>
                                </div>
                                <div className="w-full h-3 bg-bg-tertiary rounded-full overflow-hidden">
                                    <div
                                        className={`h-full ${plan === 'AddOns' ? 'bg-text-tertiary' : getBarColor(plan)}`}
                                        style={{ width: `${(revenue / stats.totalRevenue) * 100}%` }}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Plan Counts */}
                <div className="card p-6">
                    <h2 className="text-lg font-bold text-text-primary mb-6">Subscriptions Distribution</h2>
                    <div className="space-y-6">
                        {stats?.planDistribution && stats.planDistribution.map((item: any) => (
                            <div key={item.name}>
                                <div className="flex justify-between items-end mb-1">
                                    <span className="font-medium text-text-primary">{item.name}</span>
                                    <span className="text-sm text-text-secondary">
                                        {item.value} Clients
                                    </span>
                                </div>
                                <div className="w-full h-3 bg-bg-tertiary rounded-full overflow-hidden">
                                    <div
                                        className={`h-full ${getBarColor(item.name)}`}
                                        style={{ width: `${(item.value / stats.totalClients) * 100}%` }}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
