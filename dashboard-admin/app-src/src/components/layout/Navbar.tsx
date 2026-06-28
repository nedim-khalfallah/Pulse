'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { User, LogOut, ChevronDown, HelpCircle, Settings, Bell } from 'lucide-react';
import Image from 'next/image';
import LanguageSwitcher from '../common/LanguageSwitcher';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useTranslation } from '@/i18n/provider';
import { useAuth } from '@/lib/auth-context';
import styles from './Navbar.module.css';
import NotificationsMenu from '../common/NotificationsMenu';

export default function Navbar() {
    const pathname = usePathname();
    const router = useRouter();
    const { user, logout } = useAuth();
    const [showUserMenu, setShowUserMenu] = useState(false);
    const [showNotifications, setShowNotifications] = useState(false);
    const { t } = useTranslation();

    const menuRef = useRef<HTMLDivElement>(null);
    const notificationsRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setShowUserMenu(false);
            }
            if (notificationsRef.current && !notificationsRef.current.contains(event.target as Node)) {
                setShowNotifications(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, []);

    const handleLogout = () => {
        logout();
        setShowUserMenu(false);
        router.push('/login');
    };

    // Don't render navbar on login page
    if (pathname === '/login') return null;

    return (
        <nav className={styles.navbar}>
            <div className={styles.navbarInner}>
                <div className={styles.logo}>
                    <Image
                        src="/pulse-logo-icon.png"
                        alt="Pulse"
                        width={32}
                        height={32}
                        className="object-contain"
                    />
                </div>

                <div className={styles.controls}>
                    <div className={styles.systemStatus}>
                        <div className={styles.statusDot}></div>
                        <span className={styles.statusText}>
                            {user?.clientName || t('header.systemStatus')}
                        </span>
                    </div>

                    <div className={styles.divider}></div>

                    <LanguageSwitcher />

                    <ThemeToggle />

                    <Link href="/settings" className={styles.settingsLink} title="Settings" aria-label="Settings">
                        <Settings size={18} />
                    </Link>

                    <div style={{ position: 'relative' }} ref={notificationsRef}>
                        <button
                            className={styles.settingsLink}
                            onClick={() => setShowNotifications(!showNotifications)}
                            title="Notifications"
                            aria-label="Notifications"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                        >
                            <Bell size={18} />
                        </button>
                        {showNotifications && (
                            <div className={styles.notificationsPopup}>
                                <NotificationsMenu onClose={() => setShowNotifications(false)} />
                            </div>
                        )}
                    </div>

                    <div className={styles.userMenu} ref={menuRef}>
                        <button
                            className={`${styles.userButton} ${showUserMenu ? styles.active : ''}`}
                            onClick={() => setShowUserMenu(!showUserMenu)}
                        >
                            <div className={styles.avatar}>
                                <User size={16} />
                            </div>
                            <span className={styles.username}>{user?.username || t('user.admin')}</span>
                            <ChevronDown
                                size={14}
                                className={`${styles.arrow} ${showUserMenu ? styles.arrowUp : ''}`}
                            />
                        </button>

                        {showUserMenu && (
                            <div className={styles.userMenuContent}>
                                <div className={styles.userMenuHeader}>
                                    <div className={styles.userName}>{user?.username || t('user.adminUser')}</div>
                                    <div className={styles.userRole}>{user?.role || t('user.administrator')}</div>
                                </div>
                                <div className={styles.userMenuDivider} />
                                <Link href="/profile" className={styles.userMenuItem}>
                                    <User size={16} />
                                    <span>{t('nav.profile')}</span>
                                </Link>
                                <Link href="/help" className={styles.userMenuItem}>
                                    <HelpCircle size={16} />
                                    <span>{t('nav.helpAbout')}</span>
                                </Link>
                                <div className={styles.userMenuDivider} />
                                <button
                                    className={`${styles.userMenuItem} ${styles.logoutItem}`}
                                    onClick={handleLogout}
                                >
                                    <LogOut size={16} />
                                    <span>{t('nav.signOut')}</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </nav>
    );
}
