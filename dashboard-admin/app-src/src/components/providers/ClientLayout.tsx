'use client';

import { ReactNode, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { I18nProvider } from '@/i18n/provider';
import { AuthProvider, useAuth } from '@/lib/auth-context';
import { ThemeProvider } from '@/contexts/ThemeContext';
import Navbar from '@/components/layout/Navbar';
import ScrollSidebar from '@/components/layout/ScrollSidebar';
import MainWrapper from '@/components/layout/MainWrapper';
import { KeyboardShortcutsHelp } from '@/components/KeyboardShortcutsHelp';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';

// ── Inner guard — runs inside AuthProvider so it can read auth state ──────
function AuthGuard({ children, isLoginPage }: { children: ReactNode; isLoginPage: boolean }) {
    const { isAuthenticated, isLoading } = useAuth();
    const router = useRouter();

    useEffect(() => {
        if (isLoading) return;
        if (!isAuthenticated && !isLoginPage) {
            router.replace('/login');
        } else if (isAuthenticated && isLoginPage) {
            router.replace('/');
        }
    }, [isAuthenticated, isLoading, isLoginPage, router]);

    // Show blank screen while auth resolves (prevents page flash)
    if (isLoading) {
        return (
            <div style={{
                minHeight: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--bg-primary)',
                color: 'var(--color-sage)',
                fontFamily: 'var(--font-data)',
                fontSize: '13px',
                letterSpacing: '0.05em',
            }}>
                Loading…
            </div>
        );
    }

    // Block rendering protected content until redirect fires
    if (!isAuthenticated && !isLoginPage) return null;

    return <>{children}</>;
}

export default function ClientLayout({ children }: { children: ReactNode }) {
    const pathname = usePathname();
    const isLoginPage = pathname === '/login' || pathname === '/reset-password';

    // Enable keyboard shortcuts
    useKeyboardShortcuts();

    return (
        <ThemeProvider>
            <AuthProvider>
                <I18nProvider>
                    <AuthGuard isLoginPage={isLoginPage}>
                        {isLoginPage ? (
                            // Login/reset pages — no chrome
                            <main style={{ minHeight: '100vh' }}>{children}</main>
                        ) : (
                            // Authenticated shell
                            <>
                                <Navbar />
                                <ScrollSidebar />
                                <MainWrapper>
                                    <main style={{
                                        marginTop: 'var(--navbar-height)',
                                        minHeight: 'calc(100vh - var(--navbar-height))'
                                    }}>
                                        {children}
                                    </main>
                                </MainWrapper>
                                <KeyboardShortcutsHelp />
                            </>
                        )}
                    </AuthGuard>
                </I18nProvider>
            </AuthProvider>
        </ThemeProvider>
    );
}
