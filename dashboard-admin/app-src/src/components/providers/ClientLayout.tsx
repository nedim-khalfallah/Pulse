'use client';

import { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { I18nProvider } from '@/i18n/provider';
import { AuthProvider } from '@/lib/auth-context';
import { ThemeProvider } from '@/contexts/ThemeContext';
import Navbar from '@/components/layout/Navbar';
import ScrollSidebar from '@/components/layout/ScrollSidebar';
import MainWrapper from '@/components/layout/MainWrapper';
import { KeyboardShortcutsHelp } from '@/components/KeyboardShortcutsHelp';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';

export default function ClientLayout({ children }: { children: ReactNode }) {
    const pathname = usePathname();
    const isLoginPage = pathname === '/login';

    // Enable keyboard shortcuts
    useKeyboardShortcuts();

    return (
        <ThemeProvider>
            <AuthProvider>
                <I18nProvider>
                    <Navbar />
                    <ScrollSidebar />
                    <MainWrapper>
                        <main style={{
                            marginTop: isLoginPage ? 0 : 'var(--navbar-height)',
                            minHeight: isLoginPage ? '100vh' : 'calc(100vh - var(--navbar-height))'
                        }}>
                            {children}
                        </main>
                    </MainWrapper>
                    <KeyboardShortcutsHelp />
                </I18nProvider>
            </AuthProvider>
        </ThemeProvider>
    );
}
