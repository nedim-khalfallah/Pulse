'use client';

import { Activity, RefreshCcw } from 'lucide-react';

export default function HealthPage() {
    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-text-primary">System Health</h1>
                    <p className="text-text-secondary mt-1">Infrastructure monitoring and status metrics</p>
                </div>
                <button className="btn btn-secondary">
                    <RefreshCcw className="w-4 h-4" />
                    Refresh Status
                </button>
            </div>

            <div className="card p-12 flex flex-col items-center justify-center text-center">
                <div className="w-16 h-16 bg-bg-elevated rounded-full flex items-center justify-center mb-6">
                    <Activity className="w-8 h-8 text-text-secondary" />
                </div>
                <h3 className="text-lg font-semibold text-text-primary">Health Monitor Coming Soon</h3>
                <p className="text-text-secondary mt-2 max-w-sm">
                    Real-time status of MQTT brokers, database performance, API latency, and detection engine throughput.
                </p>
            </div>
        </div>
    );
}
