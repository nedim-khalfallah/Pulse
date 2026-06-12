'use client';

import { useState, useEffect, useRef } from 'react';
import { User, LogOut, ChevronDown, Settings } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import logoIcon from '@/public/pulse-logo-icon.png';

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
            className="fixed top-4 left-[76px] right-0 z-50 pointer-events-none transition-transform duration-300"
            style={{ height: 'var(--navbar-height)' }}
        >
            <div 
                className="w-[calc(100%-4rem)] max-w-[calc(1440px-4rem)] mx-auto h-14 bg-bg-secondary/80 backdrop-blur-md border border-border-primary/50 rounded-2xl shadow-lg flex items-center justify-between px-6 pointer-events-auto"
            >
                {/* Logo and Label */}
                <div className="flex items-center gap-3">
                    <Image
                        src={logoIcon}
                        alt="Pulse"
                        width={28}
                        height={28}
                        loading="eager"
                        className="object-contain"
                    />
                    <span style={{ fontSize: '10px', fontWeight: 700, padding: '3px 8px', borderRadius: '6px', background: '#124170', color: '#FFFFFF', fontFamily: 'var(--font-sans)', letterSpacing: '0.06em' }}>
                        SUPER ADMIN
                    </span>
                </div>

                {/* Right Controls */}
                <div className="flex items-center gap-4">
                    <div className="relative" ref={menuRef}>
                        <button 
                            onClick={() => setShowUserMenu(!showUserMenu)} 
                            className="flex items-center gap-1.5 p-1 rounded-full hover:bg-bg-hover transition-colors cursor-pointer"
                        >
                            <div className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shadow-sm" style={{ background: 'linear-gradient(135deg, #124170, #215B63)', color: '#FFFFFF' }}>
                                SA
                            </div>
                            <ChevronDown className={`w-4 h-4 text-text-secondary transition-transform duration-200 ${showUserMenu ? 'rotate-180' : ''}`} />
                        </button>

                        {/* Dropdown Menu */}
                        {showUserMenu && (
                            <div className="absolute top-[calc(100%+0.5rem)] right-0 w-60 bg-bg-secondary/95 backdrop-blur-md border border-border-primary/50 rounded-2xl shadow-xl p-2 z-50 animate-in fade-in slide-in-from-top-2 duration-200">
                                <div className="px-3 py-2 border-b border-border-primary/30 mb-2">
                                    <p className="text-sm font-semibold text-text-primary">Super Administrator</p>
                                    <p className="text-xs text-text-secondary">superadmin@pulse.local</p>
                                </div>
                                <Link
                                    href="/profile"
                                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-text-secondary hover:bg-bg-tertiary hover:text-text-primary transition-colors"
                                    onClick={() => setShowUserMenu(false)}
                                >
                                    <User className="w-4 h-4" />
                                    Profile
                                </Link>
                                <Link
                                    href="/config"
                                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-text-secondary hover:bg-bg-tertiary hover:text-text-primary transition-colors"
                                    onClick={() => setShowUserMenu(false)}
                                >
                                    <Settings className="w-4 h-4" />
                                    System Settings
                                </Link>
                                <div className="my-1 border-t border-border-primary/30"></div>
                                <button
                                    onClick={handleLogout}
                                    className="flex w-full items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-text-primary hover:bg-bg-tertiary transition-colors cursor-pointer"
                                >
                                    <LogOut className="w-4 h-4" />
                                    Sign Out
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </header>
    );
}
