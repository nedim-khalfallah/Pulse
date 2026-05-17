'use client';

import { useState, useEffect, useRef } from 'react';
import { User, LogOut, ChevronDown, Search, Settings } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';

export default function Navbar() {
    const [showUserMenu, setShowUserMenu] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setShowUserMenu(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleLogout = () => {
        if (typeof window !== 'undefined') {
            localStorage.removeItem('superadmin_token');
            localStorage.removeItem('superadmin_user');
            window.location.href = '/login';
        }
    };

    return (
        <header
            className="fixed top-0 left-0 right-0 h-[var(--navbar-height)] flex items-center px-[var(--page-padding)] gap-8 z-50"
            style={{ background: 'var(--navbar-bg)', borderBottom: '1px solid var(--border-primary)', boxShadow: 'var(--shadow-sm)' }}
        >
            {/* Logo — single full logo only */}
            <div className="flex items-center gap-3">
                <Image
                    src="/pulse-logo-full.png"
                    alt="Pulse"
                    width={100}
                    height={32}
                    loading="eager"
                    style={{ objectFit: 'contain', width: 'auto', height: '30px' }}
                />
            </div>

            {/* Navigation Links (Center/Left) */}
            <div className="flex items-center gap-1 flex-1">
                <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '4px', background: '#124170', color: '#FFFFFF', fontFamily: 'var(--font-sans)', letterSpacing: '0.06em' }}>
                    SUPER ADMIN
                </span>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-4 ml-auto">
                {/* Search */}
                <div className="relative hidden md:block w-64 search-input">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#67C090' }} />
                    <input type="text" placeholder="Search..." className="w-full pr-4 py-1.5 text-sm" style={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border-medium)', borderRadius: 'var(--radius-md)', fontFamily: 'var(--font-data)', outline: 'none', color: 'var(--text-primary)' }} onFocus={e => { e.currentTarget.style.borderColor = '#215B63'; e.currentTarget.style.boxShadow = '0 0 0 3px rgba(33,91,99,0.12)'; }} onBlur={e => { e.currentTarget.style.borderColor = 'var(--border-medium)'; e.currentTarget.style.boxShadow = 'none'; }} />
                </div>


                <div className="relative" ref={menuRef}>
                    <button onClick={() => setShowUserMenu(!showUserMenu)} className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full transition-all" style={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border-medium)' }}>
                        <div className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs" style={{ background: '#124170', color: '#AAFFC7' }}>SA</div>
                        <span className="text-sm font-semibold hidden md:block" style={{ color: '#124170', fontFamily: 'var(--font-sans)' }}>Super Admin</span>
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
