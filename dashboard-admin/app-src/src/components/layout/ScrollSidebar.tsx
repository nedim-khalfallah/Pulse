'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, AlertTriangle, Radio, FileText, BookOpen, HelpCircle, Flame } from 'lucide-react';
import styles from './ScrollSidebar.module.css';

export default function ScrollSidebar() {
    const [isVisible, setIsVisible] = useState(false);
    const pathname = usePathname();

    // Hide on login page


    useEffect(() => {
        const handleScroll = () => {
            setIsVisible(window.scrollY > 100);
        };

        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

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
        { href: '/logs', icon: <FileText size={20} />, label: 'Logs' },
        { href: '/reports', icon: <BookOpen size={20} />, label: 'Reports' },
        { href: '/simulator', icon: <Flame size={20} />, label: 'Fire Drill' },
    ];

    return (
        <aside className={`${styles.sidebar} ${isVisible ? styles.visible : ''}`}>
            <div className={styles.sidebarContent}>
                {navItems.map((item) => (
                    <Link
                        key={item.href}
                        href={item.href}
                        className={`${styles.sidebarLink} ${isActive(item.href) ? styles.active : ''}`}
                        title={item.label}
                    >
                        {item.icon}
                    </Link>
                ))}
            </div>
        </aside>
    );
}
