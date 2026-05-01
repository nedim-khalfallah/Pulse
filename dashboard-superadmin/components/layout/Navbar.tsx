'use client';

import { useState, useEffect, useRef } from 'react';
import { User, LogOut, ChevronDown, Bell, Search, Settings, Moon, Sun } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';

export default function Navbar() {
    const [showUserMenu, setShowUserMenu] = useState(false);
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setShowUserMenu(false);
            }
        };

        const savedTheme = localStorage.getItem('theme') as 'dark' | 'light' || 'dark';
        setTheme(savedTheme);
        document.documentElement.setAttribute('data-theme', savedTheme);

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
        if (typeof window !== 'undefined') {
            localStorage.removeItem('superadmin_token');
            localStorage.removeItem('superadmin_user');
            window.location.href = '/login';
        }
    };

    return (
        <header className="fixed top-0 left-0 right-0 h-[var(--navbar-height)] bg-bg-secondary border-b border-border-subtle flex items-center px-[var(--page-padding)] gap-8 z-50">
            {/* Logo Area (Left) */}
            <div className="flex items-center gap-3">
                <Image
                    src="/pulse-logo-icon.png"
                    alt="Pulse"
                    width={32}
                    height={32}
                    className="object-contain"
                    style={{ filter: 'var(--logo-filter, none)' }}
                />
                <Image
                    src="/pulse-logo-full.png"
                    alt="Pulse"
                    width={90}
                    height={28}
                    className="object-contain hidden sm:block"
                    style={{ filter: 'var(--logo-filter, none)' }}
                />
            </div>

            {/* Navigation Links (Center/Left) */}
            <div className="flex items-center gap-1 flex-1">
                <span className="text-xs font-semibold px-2 py-1 rounded bg-bg-elevated text-text-primary border border-border-strong">
                    SUPER ADMIN
                </span>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-4 ml-auto">
                {/* Search */}
                <div className="relative hidden md:block w-64">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary w-4 h-4" />
                    <input
                        type="text"
                        placeholder="Search..."
                        className="w-full pl-9 pr-4 py-1.5 bg-bg-tertiary border border-border-medium rounded-[var(--radius-md)] text-sm text-text-primary focus:border-text-primary transition-colors"
                    />
                </div>

                <div className="w-px h-6 bg-border-subtle mx-2"></div>

                <button className="w-9 h-9 flex items-center justify-center rounded-[var(--radius-md)] text-text-secondary hover:bg-bg-tertiary hover:text-text-primary transition-all relative">
                    <Bell className="w-5 h-5" />
                    <span className="absolute top-2 right-2 w-1.5 h-1.5 bg-text-primary rounded-full border border-bg-secondary animate-none"></span>
                </button>

                <button
                    onClick={toggleTheme}
                    className="w-9 h-9 flex items-center justify-center rounded-[var(--radius-md)] text-text-secondary hover:bg-bg-tertiary hover:text-text-primary transition-all"
                >
                    {theme === 'dark' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                </button>

                <div className="relative" ref={menuRef}>
                    <button
                        onClick={() => setShowUserMenu(!showUserMenu)}
                        className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-full bg-bg-tertiary border border-border-medium hover:bg-bg-elevated hover:border-border-strong transition-all"
                    >
                        <div className="w-7 h-7 rounded-full bg-text-primary text-bg-primary flex items-center justify-center font-bold text-xs">
                            SA
                        </div>
                        <span className="text-sm font-medium text-text-primary hidden md:block">Super Admin</span>
                        <ChevronDown className={`w-4 h-4 text-text-secondary transition-transform duration-200 ${showUserMenu ? 'rotate-180' : ''}`} />
                    </button>

                    {/* Dropdown Menu */}
                    {showUserMenu && (
                        <div className="absolute top-[calc(100%+0.5rem)] right-0 w-60 bg-bg-secondary border border-border-subtle rounded-[var(--radius-lg)] shadow-[var(--shadow-lg)] p-2 z-50 animate-in fade-in slide-in-from-top-2 duration-200">
                            <div className="px-3 py-2 border-b border-border-subtle mb-2">
                                <p className="text-sm font-semibold text-text-primary">Super Administrator</p>
                                <p className="text-xs text-text-secondary">superadmin@pulse.local</p>
                            </div>
                            <Link
                                href="/profile"
                                className="flex items-center gap-3 px-3 py-2.5 rounded-[var(--radius-md)] text-sm text-text-secondary hover:bg-bg-tertiary hover:text-text-primary transition-colors"
                                onClick={() => setShowUserMenu(false)}
                            >
                                <User className="w-4 h-4" />
                                Profile
                            </Link>
                            <Link
                                href="/config"
                                className="flex items-center gap-3 px-3 py-2.5 rounded-[var(--radius-md)] text-text-secondary hover:bg-bg-tertiary hover:text-text-primary transition-colors"
                                onClick={() => setShowUserMenu(false)}
                            >
                                <Settings className="w-4 h-4" />
                                System Settings
                            </Link>
                            <div className="my-1 border-t border-border-subtle"></div>
                            <button
                                onClick={handleLogout}
                                className="flex w-full items-center gap-3 px-3 py-2.5 rounded-[var(--radius-md)] text-sm text-text-primary hover:bg-bg-tertiary transition-colors"
                            >
                                <LogOut className="w-4 h-4" />
                                Sign Out
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
}
