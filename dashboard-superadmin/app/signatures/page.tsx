'use client';

import { Shield, Plus, Search, Filter } from 'lucide-react';

export default function SignaturesPage() {
    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-text-primary">Detection Signatures</h1>
                    <p className="text-text-secondary mt-1">Manage and update intrusion detection rules</p>
                </div>
                <button className="btn btn-primary">
                    <Plus className="w-4 h-4" />
                    Add Signature
                </button>
            </div>

            <div className="card p-12 flex flex-col items-center justify-center text-center">
                <div className="w-16 h-16 bg-bg-elevated rounded-full flex items-center justify-center mb-6">
                    <Shield className="w-8 h-8 text-text-secondary" />
                </div>
                <h3 className="text-lg font-semibold text-text-primary">Signatures Management Coming Soon</h3>
                <p className="text-text-secondary mt-2 max-w-sm">
                    This module will allow you to configure global detection rules, import Suricata/Snort signatures, and manage versioning.
                </p>
            </div>
        </div>
    );
}
