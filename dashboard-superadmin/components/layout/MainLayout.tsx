'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import Sidebar from "@/components/layout/Sidebar";
import Navbar from "@/components/layout/Navbar";
import { isAuthenticated } from '@/lib/api-client';

export default function MainLayout({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const router = useRouter();
    const isLoginPage = pathname === '/login';
    const [isAuth, setIsAuth] = useState<boolean | null>(null);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (!mounted) return;

        // Check authentication status on mount and path change
        const checkAuth = () => {
            const authenticated = isAuthenticated();
            setIsAuth(authenticated);

            if (!authenticated && !isLoginPage) {
                router.push('/login');
            } else if (authenticated && isLoginPage) {
                router.push('/');
            }
        };

        checkAuth();

        // Add event listener for storage changes (handle logout from other tabs)
        if (typeof window !== 'undefined') {
            window.addEventListener('storage', checkAuth);
            return () => window.removeEventListener('storage', checkAuth);
        }
    }, [pathname, isLoginPage, router, mounted]);

    // Show loading while mounting or checking auth to prevent flash
    if (!mounted || isAuth === null) {
        return <div className="min-h-screen bg-bg-primary flex items-center justify-center text-text-secondary">Loading...</div>;
    }

    if (isLoginPage) {
        return <main className="min-h-screen bg-bg-primary">{children}</main>;
    }

    // Only render guarded layout if authenticated
    if (!isAuth) {
        return null; // Will redirect in useEffect
    }

    return (
        <>
            <Navbar />
            <div className="flex min-h-screen">
                <Sidebar />
                <main className="flex-1 ml-sidebar pt-[calc(var(--navbar-height)+4.5rem)] px-[var(--page-padding)] pb-[var(--page-padding)] bg-bg-primary overflow-x-hidden">
                    <div className="max-w-[calc(1440px-4rem)] w-[calc(100%-4rem)] mx-auto animate-fade-in">
                        {children}
                    </div>
                </main>
            </div>
        </>
    );
}
