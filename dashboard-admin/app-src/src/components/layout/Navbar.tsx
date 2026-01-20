'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, AlertTriangle, Radio, FileText, User, LogOut, ChevronDown, Moon, Sun } from 'lucide-react';
import styles from './Navbar.module.css';

export default function Navbar() {
    const pathname = usePathname();
    const [showUserMenu, setShowUserMenu] = useState(false);
    const [isVisible, setIsVisible] = useState(true);
    const [lastScrollY, setLastScrollY] = useState(0);
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');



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

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setShowUserMenu(false);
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
        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
    };

    if (pathname === '/login') return null;

    const isActive = (href: string) => {
        if (href === '/') return pathname === '/';
        return pathname.startsWith(href);
    };

    const navItems = [
        { href: '/', label: 'Dashboard', icon: <LayoutDashboard size={16} /> },
        { href: '/alerts', label: 'Alerts', icon: <AlertTriangle size={16} /> },
        { href: '/sensors', label: 'Sensors', icon: <Radio size={16} /> },
        { href: '/logs', label: 'Logs', icon: <FileText size={16} /> },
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

            <div className={styles.rightSection}>
                <div className={styles.systemStatus}>
                    <div className={styles.statusDot}></div>
                    <span className={styles.statusText}>System Operational</span>
                </div>

                <div className={styles.divider}></div>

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
                        <span className={styles.username}>Admin</span>
                        <ChevronDown
                            size={14}
                            className={`${styles.arrow} ${showUserMenu ? styles.arrowUp : ''}`}
                        />
                    </button>

                    {showUserMenu && (
                        <div className={styles.dropdown}>
                            <Link href="/profile" className={styles.dropdownItem}>
                                <User size={16} />
                                <span>Profile</span>
                            </Link>
                            <Link href="/login" className={styles.dropdownItem}>
                                <LogOut size={16} />
                                <span>Logout</span>
                            </Link>
                        </div>
                    )}
                </div>
            </div>
        </nav>
    );
}
