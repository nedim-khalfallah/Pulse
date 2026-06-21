'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import Image from 'next/image';
import {
    LayoutDashboard,
    AlertTriangle,
    Radio,
    FileText,
    User,
    LogOut,
    Activity,
    BarChart2,
    Users,
    CreditCard,
    Flame,
    Palette,
} from 'lucide-react';
import { useTranslation } from '@/i18n/provider';
import styles from './Sidebar.module.css';

interface NavItem {
    href: string;
    labelKey: string;
    icon: React.ReactNode;
}

const navItems: NavItem[] = [
    { href: '/', labelKey: 'nav.dashboard', icon: <LayoutDashboard size={20} /> },
    { href: '/alerts', labelKey: 'nav.alerts', icon: <AlertTriangle size={20} /> },
    { href: '/sensors', labelKey: 'nav.sensors', icon: <Radio size={20} /> },
    { href: '/health', labelKey: 'nav.health', icon: <Activity size={20} /> },
    { href: '/logs', labelKey: 'nav.systemLogs', icon: <FileText size={20} /> },
    { href: '/reports', labelKey: 'nav.reports', icon: <BarChart2 size={20} /> },
    { href: '/simulator', labelKey: 'nav.simulator', icon: <Flame size={20} /> },
    { href: '/users', labelKey: 'nav.users', icon: <Users size={20} /> },
    { href: '/settings', labelKey: 'nav.settings', icon: <CreditCard size={20} /> },
    { href: '/profile', labelKey: 'nav.profile', icon: <User size={20} /> },
    { href: '/design-system', labelKey: 'nav.designSystem', icon: <Palette size={20} /> },
];

export default function Sidebar() {
    const pathname = usePathname();
    const { t } = useTranslation();

    const isActive = (href: string) => {
        if (href === '/') {
            return pathname === '/';
        }
        return pathname.startsWith(href);
    };

    return (
        <aside className={styles.sidebar}>
            {/* Logo */}
            <div className={styles.logo}>
                <div className={styles.logoIcon}>
                    <Image
                        src="/pulse-logo-icon.png"
                        alt="Pulse"
                        width={28}
                        height={28}
                        className="object-contain"
                    />
                </div>
                <Image
                    src="/pulse-logo-full.png"
                    alt="Pulse"
                    width={80}
                    height={24}
                    className="object-contain"
                />
            </div>

            {/* Navigation */}
            <nav className={styles.nav}>
                <div className={styles.navSection}>
                    <span className={styles.navSectionTitle}>{t('nav.main')}</span>
                    <ul className={styles.navList}>
                        {navItems.map((item) => (
                            <li key={item.href}>
                                <Link
                                    href={item.href}
                                    className={`${styles.navItem} ${isActive(item.href) ? styles.navItemActive : ''}`}
                                >
                                    {isActive(item.href) && (
                                        <motion.div
                                            layoutId="activeNav"
                                            className={styles.activeIndicator}
                                            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                                        />
                                    )}
                                    <span className={styles.navIcon}>{item.icon}</span>
                                    <span className={styles.navLabel}>{t(item.labelKey)}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            </nav>

            {/* Footer */}
            <div className={styles.footer}>
                <Link href="/login" className={styles.logoutBtn}>
                    <LogOut size={18} />
                    <span>{t('nav.logout')}</span>
                </Link>
                <div className={styles.version}>{t('version')}</div>
            </div>
        </aside>
    );
}
