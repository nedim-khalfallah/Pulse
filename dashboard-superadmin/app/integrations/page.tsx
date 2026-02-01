'use client';

import { Bell, Plus } from 'lucide-react';

export default function IntegrationsPage() {
    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-text-primary">Integrations</h1>
                    <p className="text-text-secondary mt-1">Manage external webhooks and notification channels</p>
                </div>
                <button className="btn btn-primary">
                    <Plus className="w-4 h-4" />
                    Add Integration
                </button>
            </div>

            <div className="card p-12 flex flex-col items-center justify-center text-center">
                <div className="w-16 h-16 bg-bg-elevated rounded-full flex items-center justify-center mb-6">
                    <Bell className="w-8 h-8 text-text-secondary" />
                </div>
                <h3 className="text-lg font-semibold text-text-primary">Integrations Hub Coming Soon</h3>
                <p className="text-text-secondary mt-2 max-w-sm">
                    Connect VetraGuard to Slack, Microsoft Teams, PagerDuty, and custom webhooks for event notifications.
                </p>
            </div>
        </div>
    );
}
