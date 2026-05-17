'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
    Home,
    Users,
    Building2,
    Radio,
    Shield,
    ShieldCheck,
    AlertTriangle,
    FileText,
    DollarSign,
    Activity,
    Bell,
    BarChart3,
    Settings,
    LogOut,
    HelpCircle,
    BrainCircuit,
    Blocks,
    ChevronRight,
    ChevronDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { clearAuth } from '@/lib/api-client';

const menuGroups = [
    {
        title: 'Core Management',
        items: [
            { icon: Home,          label: 'Overview',      href: '/' },
            { icon: Building2,     label: 'Organizations', href: '/clients' },
            { icon: Users,         label: 'User Access',   href: '/users' },
            { icon: Radio,         label: 'Sensor Fleet',  href: '/sensors' },
        ]
    },
    {
        title: 'Threat Detection',
        items: [
            { icon: AlertTriangle, label: 'Active Alerts', href: '/alerts' },
            { icon: Shield,        label: 'Signatures',    href: '/signatures' },
            { icon: ShieldCheck,   label: 'Sigma Review',  href: '/signatures/review' },
            { icon: BrainCircuit,  label: 'ML Engine',     href: '/models' },
        ]
    },
    {
        title: 'Analytics & Audit',
        items: [
            { icon: FileText,      label: 'System Logs',   href: '/logs' },
            { icon: BarChart3,     label: 'Reports',       href: '/reports' },
            { icon: DollarSign,    label: 'Finance',       href: '/finance' },
            { icon: Activity,      label: 'Platform Health',href: '/health' },
        ]
    },
    {
        title: 'System & Policy',
        items: [
            { icon: Blocks,        label: 'Integrations',  href: '/integrations' },
            { icon: Bell,          label: 'Notifications', href: '/notifications' },
            { icon: Settings,      label: 'Configuration', href: '/config' },
        ]
    }
];

export default function Sidebar() {
    const pathname = usePathname();
    const router = useRouter();

    const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

    // Initialize open groups based on active route
    useEffect(() => {
        const initial: Record<string, boolean> = { ...openGroups };
        let stateChanged = false;
        
        menuGroups.forEach(group => {
            const hasActive = group.items.some(item => pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href)));
            if (hasActive && !initial[group.title]) {
                initial[group.title] = true;
                stateChanged = true;
            }
        });
        
        // Default to keeping Threat Detection open always
        if (initial['Threat Detection'] === undefined) {
            initial['Threat Detection'] = true;
            stateChanged = true;
        }

        if (stateChanged) {
            setOpenGroups(initial);
        }
    }, [pathname]);

    const handleLogout = () => {
        clearAuth();
        router.push('/login');
    };

    const toggleGroup = (title: string) => {
        setOpenGroups(prev => ({ ...prev, [title]: !prev[title] }));
    };

    return (
        // Brand: Navy bg, left Sage border accent
        <aside
            className="fixed left-0 top-[var(--navbar-height)] bottom-0 w-[var(--sidebar-width)] flex flex-col z-40"
            style={{
                background: 'var(--sidebar-bg)',
                borderRight: '1px solid var(--border-primary)',
                borderLeft: '3px solid rgba(103,192,144,0.2)',
            }}
        >
            {/* Navigation */}
            <nav className="flex-1 overflow-y-auto py-4 px-3 custom-scrollbar">
                <div className="space-y-4">
                    {menuGroups.map((group) => {
                        const isOpen = openGroups[group.title] || false;
                        const hasActiveInside = group.items.some(item => pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href)));
                        
                        return (
                            <div key={group.title} className="space-y-1">
                                <button
                                    onClick={() => toggleGroup(group.title)}
                                    className="w-full flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-[rgba(255,255,255,0.05)] transition-colors cursor-pointer group"
                                >
                                    <span
                                        className={`text-[11px] font-bold uppercase tracking-wider ${hasActiveInside ? 'text-[var(--nav-active-text)]' : 'text-[var(--sidebar-label)] group-hover:text-white transition-colors'}`}
                                    >
                                        {group.title}
                                    </span>
                                    {isOpen ? (
                                        <ChevronDown className={`w-3.5 h-3.5 ${hasActiveInside ? 'text-[var(--nav-active-text)]' : 'text-[var(--sidebar-label)]'}`} />
                                    ) : (
                                        <ChevronRight className={`w-3.5 h-3.5 ${hasActiveInside ? 'text-[var(--nav-active-text)]' : 'text-[var(--sidebar-label)]'}`} />
                                    )}
                                </button>
                                
                                <AnimatePresence initial={false}>
                                    {isOpen && (
                                        <motion.ul
                                            initial={{ height: 0, opacity: 0 }}
                                            animate={{ height: 'auto', opacity: 1 }}
                                            exit={{ height: 0, opacity: 0 }}
                                            transition={{ duration: 0.2 }}
                                            className="space-y-0.5 overflow-hidden pl-1"
                                        >
                                            {group.items.map((item) => {
                                                const Icon = item.icon;
                                                const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
                                                return (
                                                    <li key={item.href}>
                                                        <Link
                                                            href={item.href}
                                                            className={`sidebar-link${isActive ? ' active' : ''}`}
                                                            style={{ color: isActive ? 'var(--nav-active-text)' : 'var(--sidebar-text)' }}
                                                        >
                                                            {isActive && (
                                                                <motion.div
                                                                    layoutId="activeNav"
                                                                    className="absolute inset-0 rounded-[var(--radius-md)] z-[-1]"
                                                                    style={{ background: 'var(--nav-active-bg)', borderLeft: '3px solid var(--nav-active-text)' }}
                                                                    transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                                                                />
                                                            )}
                                                            <Icon size={16} />
                                                            <span style={{ fontWeight: isActive ? 700 : 500, fontSize: '0.9rem' }}>{item.label}</span>
                                                        </Link>
                                                    </li>
                                                );
                                            })}
                                        </motion.ul>
                                    )}
                                </AnimatePresence>
                            </div>
                        );
                    })}
                </div>
            </nav>

            {/* Footer */}
            <div className="p-4 space-y-1" style={{ borderTop: '1px solid var(--border-primary)' }}>
                <Link
                    href="/help"
                    className="sidebar-link"
                    style={{ color: pathname.startsWith('/help') ? 'var(--nav-active-text)' : 'var(--sidebar-text)', fontSize: '0.9rem' }}
                >
                    <HelpCircle size={16} />
                    <span>Documentation</span>
                </Link>
                
                <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-3 px-3 py-2 rounded-[var(--radius-md)] transition-all duration-200 text-[0.9rem] font-medium cursor-pointer"
                    style={{ color: 'var(--sidebar-text-muted)', fontFamily: 'var(--font-sans)' }}
                    onMouseEnter={e => {
                        e.currentTarget.style.color = '#ff6b6b';
                        e.currentTarget.style.background = 'rgba(255,100,100,0.12)';
                    }}
                    onMouseLeave={e => {
                        e.currentTarget.style.color = 'var(--sidebar-text-muted)';
                        e.currentTarget.style.background = 'transparent';
                    }}
                >
                    <LogOut size={16} />
                    Logout
                </button>
            </div>
        </aside>
    );
}
