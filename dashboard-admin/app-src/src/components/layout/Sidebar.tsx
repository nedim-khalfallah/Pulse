'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import {
    LayoutDashboard,
    AlertTriangle,
    Radio,
    FileText,
    User,
    LogOut,
    Shield,
} from 'lucide-react';
import styles from './Sidebar.module.css';

interface NavItem {
    href: string;
    label: string;
    icon: React.ReactNode;
}

const navItems: NavItem[] = [
    { href: '/', label: 'Dashboard', icon: <LayoutDashboard size={20} /> },
    { href: '/alerts', label: 'Alerts', icon: <AlertTriangle size={20} /> },
    { href: '/sensors', label: 'Sensors', icon: <Radio size={20} /> },
    { href: '/logs', label: 'System Logs', icon: <FileText size={20} /> },
    { href: '/profile', label: 'Profile', icon: <User size={20} /> },
];

export default function Sidebar() {
    const pathname = usePathname();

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
                    <Shield size={24} />
                </div>
                <span className={styles.logoText}>VetraGuard</span>
            </div>

            {/* Navigation */}
            <nav className={styles.nav}>
                <div className={styles.navSection}>
                    <span className={styles.navSectionTitle}>Main</span>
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
                                    <span className={styles.navLabel}>{item.label}</span>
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
                    <span>Logout</span>
                </Link>
                <div className={styles.version}>v1.0.0</div>
            </div>
        </aside>
    );
}
