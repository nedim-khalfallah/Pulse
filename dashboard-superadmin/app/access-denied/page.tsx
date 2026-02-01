'use client';

import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';

export default function AccessDeniedPage() {
    return (
        <div className="min-h-screen flex items-center justify-center bg-bg-primary p-4 text-center">
            <div className="max-w-md space-y-6">
                <div className="flex justify-center">
                    <div className="w-20 h-20 bg-bg-elevated rounded-full flex items-center justify-center">
                        <ShieldAlert className="w-10 h-10 text-text-primary" />
                    </div>
                </div>

                <h1 className="text-3xl font-bold text-text-primary">Access Denied</h1>
                <p className="text-text-secondary">
                    You do not have the required permissions to access this specific resource.
                    This area is restricted to Super Administrators only.
                </p>

                <div className="pt-4">
                    <Link href="/" className="btn btn-primary inline-flex">
                        Return to Dashboard
                    </Link>
                </div>

                <div className="pt-2">
                    <Link href="/login" className="text-sm text-text-tertiary hover:text-text-primary transition-colors">
                        Switch Account
                    </Link>
                </div>
            </div>
        </div>
    );
}
