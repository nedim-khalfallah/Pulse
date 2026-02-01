'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutDashboard, AlertTriangle, Radio, FileText, User, LogOut, ChevronDown, Moon, Sun, BookOpen, HelpCircle, Bell } from 'lucide-react';
import NotificationsMenu from '../common/NotificationsMenu';
import LanguageSwitcher from '../common/LanguageSwitcher';
import { mockNotifications } from '@/lib/mock-notifications';
import { useTranslation } from '@/i18n/provider';
import { useAuth } from '@/lib/auth-context';
import styles from './Navbar.module.css';

export default function Navbar() {
    const pathname = usePathname();
    const router = useRouter();
    const { user, logout } = useAuth();
    const [showUserMenu, setShowUserMenu] = useState(false);
    const [showNotifications, setShowNotifications] = useState(false);
    const [isVisible, setIsVisible] = useState(true);
    const [lastScrollY, setLastScrollY] = useState(0);
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');
    const { t } = useTranslation();

    const [unreadCount, setUnreadCount] = useState(0);

    const fetchUnreadCount = async () => {
        try {
            const { metricsService } = await import('@/lib/api-services');
            // Use 'new' state count as unread count regarding of alerts service
            const { alertsService } = await import('@/lib/api-services');
            const counts = await alertsService.getStateCounts();
            setUnreadCount(counts.new);
        } catch (error) {
            console.error('Failed to fetch unread count:', error);
        }
    };

    // Initial fetch and poll - only when authenticated
    useEffect(() => {
        // Don't fetch if not authenticated or on login page
        if (!user || pathname === '/login') return;

        fetchUnreadCount();
        const interval = setInterval(fetchUnreadCount, 60000);
        return () => clearInterval(interval);
    }, [user, pathname]);

    useEffect(() => {
        const savedTheme = localStorage.getItem('theme') as 'dark' | 'light' || 'dark';
        setTheme(savedTheme);
        document.documentElement.setAttribute('data-theme', savedTheme);
    }, []);

    useEffect(() => {
        const handleScroll = () => {
            const currentScrollY = window.scrollY;
            if (currentScrollY > lastScrollY && currentScrollY > 100) {
                setIsVisible(false);
            } else {
                setIsVisible(true);
            }
            setLastScrollY(currentScrollY);
        };

        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, [lastScrollY]);

    const menuRef = useRef<HTMLDivElement>(null);
    const notifRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setShowUserMenu(false);
            }
            if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
                setShowNotifications(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, []);

    const toggleTheme = () => {
        const newTheme = theme === 'dark' ? 'light' : 'dark';
        setTheme(newTheme);
        localStorage.setItem('theme', newTheme);
        document.documentElement.setAttribute('data-theme', newTheme);
    };

    const handleLogout = () => {
        logout();
        setShowUserMenu(false);
        router.push('/login');
    };

    // Don't render navbar on login page
    if (pathname === '/login') return null;

    const isActive = (href: string) => {
        if (href === '/') return pathname === '/';
        return pathname.startsWith(href);
    };

    const navItems = [
        { href: '/', label: t('nav.dashboard'), icon: <LayoutDashboard size={16} /> },
        { href: '/alerts', label: t('nav.alerts'), icon: <AlertTriangle size={16} /> },
        { href: '/sensors', label: t('nav.sensors'), icon: <Radio size={16} /> },
        { href: '/logs', label: t('nav.logs'), icon: <FileText size={16} /> },
        { href: '/reports', label: t('nav.reports'), icon: <BookOpen size={16} /> },
        { href: '/help', label: t('nav.help'), icon: <HelpCircle size={16} /> },
    ];

    return (
        <nav className={`${styles.navbar} ${!isVisible ? styles.hidden : ''}`}>
            <div className={styles.logo}>
                <div className={styles.logoIcon}>V</div>
            </div>

            <div className={styles.navLinks}>
                {navItems.map((item) => (
                    <Link
                        key={item.href}
                        href={item.href}
                        className={`${styles.navLink} ${isActive(item.href) ? styles.active : ''}`}
                    >
                        {item.icon}
                        <span>{item.label}</span>
                    </Link>
                ))}
            </div>

            <div className={styles.controls}>
                <div className={styles.notificationsWrapper} ref={notifRef}>
                    <button
                        className={`${styles.iconButton} ${showNotifications ? styles.active : ''}`}
                        onClick={() => setShowNotifications(!showNotifications)}
                    >
                        <Bell size={18} />
                        {unreadCount > 0 && <span className={styles.notificationBadge}>{unreadCount}</span>}
                    </button>
                    {showNotifications && <NotificationsMenu onClose={() => setShowNotifications(false)} onMarkRead={fetchUnreadCount} />}
                </div>

                <div className={styles.systemStatus}>
                    <div className={styles.statusDot}></div>
                    <span className={styles.statusText}>
                        {user?.clientName || t('header.systemStatus')}
                    </span>
                </div>

                <div className={styles.divider}></div>

                <LanguageSwitcher />

                <button onClick={toggleTheme} className={styles.themeToggle} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
                    {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
                </button>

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
        </nav>
    );
}
