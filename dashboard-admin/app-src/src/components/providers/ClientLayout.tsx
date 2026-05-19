'use client';

import { ReactNode, useEffect, useState, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { io } from 'socket.io-client';
import { getToken } from '@/lib/api-client';
import { Wifi, WifiOff, AlertTriangle, X } from 'lucide-react';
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

interface Toast {
    id: string;
    hostname: string;
    status: string;
    timestamp: Date;
    isExiting?: boolean;
}

function SensorStatusToastManager() {
    const [toasts, setToasts] = useState<Toast[]>([]);
    const { isAuthenticated } = useAuth();

    useEffect(() => {
        if (!isAuthenticated) {
            setToasts([]);
            return;
        }

        const token = getToken();
        if (!token) return;

        const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
        const baseUrl = rawApiUrl.replace(/\/api\/v1\/?$/, '');

        const socket = io(`${baseUrl}/notifications`, {
            transports: ['websocket'],
            auth: { token },
            query: { token }
        });

        socket.on('connect', () => {
            console.log('Global notification service connected');
        });

        socket.on('sensor_status', (event: any) => {
            console.log('Real-time sensor status transition:', event);
            if (event?.data) {
                const { id, hostname, status } = event.data;
                const toastId = `${id}-${Date.now()}`;
                
                // Add new toast
                setToasts(prev => [
                    ...prev,
                    {
                        id: toastId,
                        hostname: hostname || `Sensor #${id}`,
                        status: status || 'unknown',
                        timestamp: new Date()
                    }
                ]);

                // Auto remove after 6 seconds (trigger exit animation first at 5.6s)
                setTimeout(() => {
                    setToasts(prev =>
                        prev.map(t => t.id === toastId ? { ...t, isExiting: true } : t)
                    );
                }, 5600);

                setTimeout(() => {
                    setToasts(prev => prev.filter(t => t.id !== toastId));
                }, 6000);
            }
        });

        return () => {
            socket.disconnect();
        };
    }, [isAuthenticated]);

    const removeToast = (id: string) => {
        setToasts(prev =>
            prev.map(t => t.id === id ? { ...t, isExiting: true } : t)
        );
        setTimeout(() => {
            setToasts(prev => prev.filter(t => t.id !== id));
        }, 350);
    };

    if (toasts.length === 0) return null;

    return (
        <div style={{
            position: 'fixed',
            bottom: '24px',
            left: '24px',
            zIndex: 99999,
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            pointerEvents: 'none'
        }}>
            {toasts.map((toast) => {
                const status = toast.status.toLowerCase();
                const isOnline = status === 'online' || status === 'active';
                const isOffline = status === 'offline' || status === 'inactive';
                
                let borderColor = 'var(--status-warning)';
                let icon = <AlertTriangle size={20} style={{ color: 'var(--status-warning)' }} />;
                let statusText = 'Degraded';
                
                if (isOnline) {
                    borderColor = 'var(--status-success)';
                    icon = <Wifi size={20} style={{ color: 'var(--status-success)' }} />;
                    statusText = 'Online';
                } else if (isOffline) {
                    borderColor = 'var(--status-critical)';
                    icon = <WifiOff size={20} style={{ color: 'var(--status-critical)' }} />;
                    statusText = 'Offline';
                }

                return (
                    <div
                        key={toast.id}
                        style={{
                            pointerEvents: 'auto',
                            background: 'var(--bg-secondary)',
                            border: '1px solid var(--border-medium)',
                            borderLeft: `4px solid ${borderColor}`,
                            borderRadius: 'var(--radius-lg)',
                            padding: '16px',
                            boxShadow: '0 12px 30px rgba(0, 0, 0, 0.25)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '16px',
                            minWidth: '340px',
                            maxWidth: '420px',
                            animation: toast.isExiting 
                                ? 'fadeOut 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards'
                                : 'slideInLeft 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards',
                            position: 'relative'
                        }}
                    >
                        <style>{`
                            @keyframes slideInLeft {
                                from {
                                    opacity: 0;
                                    transform: translateX(-40px) scale(0.95);
                                }
                                to {
                                    opacity: 1;
                                    transform: translateX(0) scale(1);
                                }
                            }
                            @keyframes fadeOut {
                                from {
                                    opacity: 1;
                                    transform: translateY(0) scale(1);
                                }
                                to {
                                    opacity: 0;
                                    transform: translateY(15px) scale(0.95);
                                }
                            }
                        `}</style>
                        <div style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: 'var(--bg-tertiary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                        }}>
                            {icon}
                        </div>
                        <div style={{ flex: 1 }}>
                            <div style={{
                                fontSize: '13px',
                                fontWeight: 700,
                                color: 'var(--text-primary)',
                                marginBottom: '2px',
                                textTransform: 'uppercase',
                                letterSpacing: '0.04em'
                            }}>
                                Sensor Connection Alert
                            </div>
                            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                                Sensor <strong style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{toast.hostname}</strong> is now <span style={{ fontWeight: 700, color: borderColor }}>{statusText}</span>.
                            </div>
                        </div>
                        <button
                            onClick={() => removeToast(toast.id)}
                            style={{
                                background: 'none',
                                border: 'none',
                                color: 'var(--text-tertiary)',
                                cursor: 'pointer',
                                padding: '4px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                borderRadius: '50%',
                                transition: 'all 0.2s',
                                alignSelf: 'flex-start'
                            }}
                            onMouseOver={(e) => { e.currentTarget.style.background = 'var(--bg-tertiary)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
                            onMouseOut={(e) => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-tertiary)'; }}
                        >
                            <X size={14} />
                        </button>
                    </div>
                );
            })}
        </div>
    );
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
                                <SensorStatusToastManager />
                            </>
                        )}
                    </AuthGuard>
                </I18nProvider>
            </AuthProvider>
        </ThemeProvider>
    );
}
