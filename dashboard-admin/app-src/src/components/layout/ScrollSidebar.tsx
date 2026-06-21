'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, AlertTriangle, Radio, FileText, BookOpen, HelpCircle, Flame, ShieldAlert, Activity, Users, CreditCard, Palette } from 'lucide-react';
import styles from './ScrollSidebar.module.css';

export default function ScrollSidebar() {
    const pathname = usePathname();
    const [unreadCount, setUnreadCount] = useState(0);

    useEffect(() => {
        if (pathname === '/login') return;

        const fetchUnreadCount = async () => {
            try {
                const { alertsService } = await import('@/lib/api-services');
                const counts = await alertsService.getStateCounts();
                setUnreadCount(counts.new || 0);
            } catch (error) {
                console.error('Failed to fetch unread count:', error);
            }
        };

        fetchUnreadCount();
        const interval = setInterval(fetchUnreadCount, 30000);
        return () => clearInterval(interval);
    }, [pathname]);

    // Hide on login page
    if (pathname === '/login') return null;

    const isActive = (href: string) => {
        if (href === '/') return pathname === '/';
        return pathname.startsWith(href);
    };

    const navItems = [
        { href: '/', icon: <LayoutDashboard size={20} />, label: 'Dashboard' },
        { href: '/alerts', icon: <AlertTriangle size={20} />, label: 'Alerts' },
        { href: '/sensors', icon: <Radio size={20} />, label: 'Sensors' },
        { href: '/exclusions', icon: <ShieldAlert size={20} />, label: 'Exclusions' },
        { href: '/health', icon: <Activity size={20} />, label: 'Health' },
        { href: '/logs', icon: <FileText size={20} />, label: 'Logs' },
        { href: '/reports', icon: <BookOpen size={20} />, label: 'Reports' },
        { href: '/simulator', icon: <Flame size={20} />, label: 'Fire Drill' },
        { href: '/users', icon: <Users size={20} />, label: 'Users' },
        { href: '/settings', icon: <CreditCard size={20} />, label: 'Settings' },
        { href: '/help', icon: <HelpCircle size={20} />, label: 'Help' },
        { href: '/design-system', icon: <Palette size={20} />, label: 'Design System' },
    ];

    return (
        <aside className={styles.sidebar}>
            <div className={styles.sidebarContent}>
                {navItems.map((item) => (
                    <Link
                        key={item.href}
                        href={item.href}
                        className={`${styles.sidebarLink} ${isActive(item.href) ? styles.active : ''}`}
                    >
                        <span className={styles.sidebarIcon}>
                            {item.icon}
                            {item.href === '/alerts' && unreadCount > 0 && (
                                <span className={styles.badge}>{unreadCount}</span>
                            )}
                        </span>
                        <span className={styles.sidebarLabel}>{item.label}</span>
                    </Link>
                ))}
            </div>
        </aside>
    );
}
