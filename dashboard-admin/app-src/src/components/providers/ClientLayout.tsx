'use client';

import { ReactNode, useEffect, useState, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { io } from 'socket.io-client';
import { getToken, getRawApiUrl } from '@/lib/api-client';
import { Wifi, WifiOff, AlertTriangle, X, ShieldAlert } from 'lucide-react';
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
            const urlParams = new URLSearchParams(window.location.search);
            const redirectUrl = urlParams.get('redirect');
            if (redirectUrl && redirectUrl.startsWith('/')) {
                router.replace(redirectUrl);
            } else {
                router.replace('/');
            }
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
    type: 'sensor' | 'alert' | 'user' | 'system';
    hostname?: string;
    status?: string;
    alertTitle?: string;
    alertSeverity?: string;
    title?: string;
    message?: string;
    severity?: string;
    timestamp: Date;
    isExiting?: boolean;
    sensorId?: string;
    alertId?: string;
}

// Synthetic sound pop generator via Web Audio API (Zero dependencies, offline friendly)
const playPopSound = (isAlert = false) => {
    try {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioContextClass) return;
        const audioCtx = new AudioContextClass();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        if (isAlert) {
            // Alarm chirp for threat alert
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(850, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(350, audioCtx.currentTime + 0.22);
            
            gain.gain.setValueAtTime(0, audioCtx.currentTime);
            gain.gain.linearRampToValueAtTime(0.35, audioCtx.currentTime + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.22);
            
            osc.start();
            osc.stop(audioCtx.currentTime + 0.23);
        } else {
            // Soft pop for connection status state
            osc.type = 'sine';
            osc.frequency.setValueAtTime(480, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(140, audioCtx.currentTime + 0.12);
            
            gain.gain.setValueAtTime(0, audioCtx.currentTime);
            gain.gain.linearRampToValueAtTime(0.25, audioCtx.currentTime + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.12);
            
            osc.start();
            osc.stop(audioCtx.currentTime + 0.13);
        }
    } catch (e) {
        console.warn('AudioContext pop failed:', e);
    }
};

function LiveNotificationToastManager() {
    const [toasts, setToasts] = useState<Toast[]>([]);
    const { isAuthenticated } = useAuth();
    const router = useRouter();

    useEffect(() => {
        if (!isAuthenticated) {
            setToasts([]);
            return;
        }

        const token = getToken();
        if (!token) return;

        const rawApiUrl = getRawApiUrl();
        const baseUrl = rawApiUrl.replace(/\/api\/v1\/?$/, '');

        const socket = io(`${baseUrl}/notifications`, {
            transports: ['websocket'],
            auth: { token },
            query: { token }
        });

        socket.on('connect', () => {
            console.log('Global notification service connected');
            // Proactively subscribe to security alerts globally
            socket.emit('subscribe_alerts', { severities: ['critical', 'high', 'medium', 'low'] });
        });

        // 1. Listen to Sensor Status transitions
        socket.on('sensor_status', (event: any) => {
            console.log('Real-time sensor status transition:', event);
            if (event?.data) {
                const { id, hostname, status } = event.data;
                const toastId = `sensor-${id}-${Date.now()}`;
                
                // Play soft connection transition POP sound
                playPopSound(false);
                
                setToasts(prev => [
                    ...prev,
                    {
                        id: toastId,
                        type: 'sensor',
                        hostname: hostname || `Sensor #${id}`,
                        status: status || 'unknown',
                        sensorId: id ? String(id) : undefined,
                        timestamp: new Date()
                    }
                ]);

                setTimeout(() => {
                    setToasts(prev =>
                        prev.map(t => t.id === toastId ? { ...t, isExiting: true } : t)
                    );
                }, 14600);

                setTimeout(() => {
                    setToasts(prev => prev.filter(t => t.id !== toastId));
                }, 15000);
            }
        });

        // 2. Listen to Threat Incidents & Security Alerts
        socket.on('new_alert', (event: any) => {
            console.log('Real-time threat alert notification:', event);
            if (event?.data) {
                const alertData = event.data;
                const toastId = `alert-${alertData.id || Math.random()}-${Date.now()}`;
                
                // Play warning alert POP chirp sound
                playPopSound(true);
                
                setToasts(prev => [
                    ...prev,
                    {
                        id: toastId,
                        type: 'alert',
                        alertTitle: alertData.ruleName || 'Security Threat Alert',
                        alertSeverity: alertData.severity || 'medium',
                        alertId: alertData.id ? String(alertData.id) : undefined,
                        sensorId: alertData.sensorId ? String(alertData.sensorId) : undefined,
                        timestamp: new Date()
                    }
                ]);

                setTimeout(() => {
                    setToasts(prev =>
                        prev.map(t => t.id === toastId ? { ...t, isExiting: true } : t)
                    );
                }, 14600);

                setTimeout(() => {
                    setToasts(prev => prev.filter(t => t.id !== toastId));
                }, 15000);
            }
        });

        // 3. Listen to User Notifications
        socket.on('notification', (event: any) => {
            console.log('Real-time user notification event:', event);
            if (event?.data) {
                const notifData = event.data;
                const toastId = `user-${notifData.id || Math.random()}-${Date.now()}`;
                
                // Play POP sound (alert sound if severity is error/warning, soft pop otherwise)
                const isCriticalOrError = notifData.severity === 'error' || notifData.severity === 'warning';
                playPopSound(isCriticalOrError);
                
                setToasts(prev => [
                    ...prev,
                    {
                        id: toastId,
                        type: 'user',
                        title: notifData.title || 'User Notification',
                        message: notifData.message || '',
                        severity: notifData.severity || 'info',
                        timestamp: new Date()
                    }
                ]);

                setTimeout(() => {
                    setToasts(prev =>
                        prev.map(t => t.id === toastId ? { ...t, isExiting: true } : t)
                    );
                }, 14600);

                setTimeout(() => {
                    setToasts(prev => prev.filter(t => t.id !== toastId));
                }, 15000);
            }
        });

        // 4. Listen to System Events
        socket.on('system_event', (event: any) => {
            console.log('Real-time system event notification:', event);
            if (event?.data) {
                const sysData = event.data;
                const toastId = `system-${Math.random()}-${Date.now()}`;
                
                // Play warning alert POP sound if high/critical
                const isCriticalOrHigh = sysData.severity === 'critical' || sysData.severity === 'high';
                playPopSound(isCriticalOrHigh);
                
                setToasts(prev => [
                    ...prev,
                    {
                        id: toastId,
                        type: 'system',
                        title: sysData.type ? `System ${sysData.type}` : 'System Event',
                        message: sysData.message || '',
                        severity: sysData.severity || 'info',
                        timestamp: new Date()
                    }
                ]);

                setTimeout(() => {
                    setToasts(prev =>
                        prev.map(t => t.id === toastId ? { ...t, isExiting: true } : t)
                    );
                }, 14600);

                setTimeout(() => {
                    setToasts(prev => prev.filter(t => t.id !== toastId));
                }, 15000);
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
            right: '24px', // Repositioned to Bottom Right
            zIndex: 99999,
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            pointerEvents: 'none'
        }}>
            {toasts.map((toast) => {
                if (toast.type === 'sensor') {
                    const status = toast.status!.toLowerCase();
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
                            className="clickable-toast"
                            onClick={() => {
                                const url = toast.sensorId ? `/sensors/${toast.sensorId}` : '/sensors';
                                router.push(url);
                            }}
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
                                    : 'slideInRight 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards',
                                position: 'relative'
                            }}
                        >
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
                                onClick={(e) => {
                                    e.stopPropagation();
                                    removeToast(toast.id);
                                }}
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
                                    alignSelf: 'flex-start',
                                    position: 'relative',
                                    zIndex: 10
                                }}
                                onMouseOver={(e) => { e.currentTarget.style.background = 'var(--bg-tertiary)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
                                onMouseOut={(e) => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-tertiary)'; }}
                            >
                                <X size={14} />
                            </button>
                        </div>
                    );
                } else if (toast.type === 'alert') {
                    // Alert Toast Vibe
                    const severity = toast.alertSeverity!.toLowerCase();
                    let severityColor = 'var(--status-medium)';
                    if (severity === 'critical') severityColor = 'var(--status-critical)';
                    else if (severity === 'high') severityColor = 'var(--status-high)';
                    else if (severity === 'low') severityColor = 'var(--status-low)';

                    return (
                        <div
                            key={toast.id}
                            className="clickable-toast"
                            onClick={() => {
                                router.push('/alerts');
                            }}
                            style={{
                                pointerEvents: 'auto',
                                background: 'var(--bg-secondary)',
                                border: '1px solid var(--border-medium)',
                                borderLeft: `4px solid ${severityColor}`,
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
                                    : 'slideInRight 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards',
                                position: 'relative'
                            }}
                        >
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
                                <ShieldAlert size={20} style={{ color: severityColor }} />
                            </div>
                            <div style={{ flex: 1 }}>
                                <div style={{
                                    fontSize: '13px',
                                    fontWeight: 700,
                                    color: severityColor,
                                    marginBottom: '2px',
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.04em'
                                }}>
                                    Threat Detection Event
                                </div>
                                <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                                    Incident <strong style={{ color: 'var(--text-primary)' }}>{toast.alertTitle}</strong> has been triggered!
                                </div>
                            </div>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    removeToast(toast.id);
                                }}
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
                                    alignSelf: 'flex-start',
                                    position: 'relative',
                                    zIndex: 10
                                }}
                                onMouseOver={(e) => { e.currentTarget.style.background = 'var(--bg-tertiary)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
                                onMouseOut={(e) => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-tertiary)'; }}
                            >
                                <X size={14} />
                            </button>
                        </div>
                    );
                } else if (toast.type === 'user') {
                    const severity = (toast.severity || 'info').toLowerCase();
                    let severityColor = 'var(--status-info)';
                    if (severity === 'error') severityColor = 'var(--status-critical)';
                    else if (severity === 'warning') severityColor = 'var(--status-warning)';
                    else if (severity === 'success') severityColor = 'var(--status-success)';

                    return (
                        <div
                            key={toast.id}
                            className="clickable-toast"
                            onClick={() => {
                                router.push('/alerts');
                            }}
                            style={{
                                pointerEvents: 'auto',
                                background: 'var(--bg-secondary)',
                                border: '1px solid var(--border-medium)',
                                borderLeft: `4px solid ${severityColor}`,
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
                                    : 'slideInRight 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards',
                                position: 'relative'
                            }}
                        >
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
                                <ShieldAlert size={20} style={{ color: severityColor }} />
                            </div>
                            <div style={{ flex: 1 }}>
                                <div style={{
                                    fontSize: '13px',
                                    fontWeight: 700,
                                    color: severityColor,
                                    marginBottom: '2px',
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.04em'
                                }}>
                                    {toast.title}
                                </div>
                                <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                                    {toast.message}
                                </div>
                            </div>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    removeToast(toast.id);
                                }}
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
                                    alignSelf: 'flex-start',
                                    position: 'relative',
                                    zIndex: 10
                                }}
                                onMouseOver={(e) => { e.currentTarget.style.background = 'var(--bg-tertiary)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
                                onMouseOut={(e) => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-tertiary)'; }}
                            >
                                <X size={14} />
                            </button>
                        </div>
                    );
                } else if (toast.type === 'system') {
                    const severity = (toast.severity || 'info').toLowerCase();
                    let severityColor = 'var(--status-info)';
                    if (severity === 'critical') severityColor = 'var(--status-critical)';
                    else if (severity === 'high') severityColor = 'var(--status-high)';
                    else if (severity === 'medium' || severity === 'warning') severityColor = 'var(--status-warning)';

                    return (
                        <div
                            key={toast.id}
                            className="clickable-toast"
                            onClick={() => {
                                router.push('/logs');
                            }}
                            style={{
                                pointerEvents: 'auto',
                                background: 'var(--bg-secondary)',
                                border: '1px solid var(--border-medium)',
                                borderLeft: `4px solid ${severityColor}`,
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
                                    : 'slideInRight 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards',
                                position: 'relative'
                            }}
                        >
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
                                <AlertTriangle size={20} style={{ color: severityColor }} />
                            </div>
                            <div style={{ flex: 1 }}>
                                <div style={{
                                    fontSize: '13px',
                                    fontWeight: 700,
                                    color: severityColor,
                                    marginBottom: '2px',
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.04em'
                                }}>
                                    {toast.title}
                                </div>
                                <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                                    {toast.message}
                                </div>
                            </div>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    removeToast(toast.id);
                                }}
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
                                    alignSelf: 'flex-start',
                                    position: 'relative',
                                    zIndex: 10
                                }}
                                onMouseOver={(e) => { e.currentTarget.style.background = 'var(--bg-tertiary)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
                                onMouseOut={(e) => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-tertiary)'; }}
                            >
                                <X size={14} />
                            </button>
                        </div>
                    );
                }
                return null;
            })}
            <style>{`
                @keyframes slideInRight {
                    from {
                        opacity: 0;
                        transform: translateX(40px) scale(0.95);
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
                .clickable-toast {
                    cursor: pointer;
                    transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.2s, box-shadow 0.2s;
                }
                .clickable-toast:hover {
                    transform: translateY(-2px) scale(1.01);
                    box-shadow: 0 16px 35px rgba(0, 0, 0, 0.35);
                    border-color: rgba(255, 255, 255, 0.25) !important;
                }
                .clickable-toast:active {
                    transform: translateY(0) scale(0.99);
                }
            `}</style>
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
                                        marginTop: 'calc(var(--navbar-height) + 1.5rem)',
                                        minHeight: 'calc(100vh - var(--navbar-height) - 1.5rem)'
                                    }}>
                                        {children}
                                    </main>
                                </MainWrapper>
                                <KeyboardShortcutsHelp />
                                <LiveNotificationToastManager />
                            </>
                        )}
                    </AuthGuard>
                </I18nProvider>
            </AuthProvider>
        </ThemeProvider>
    );
}
