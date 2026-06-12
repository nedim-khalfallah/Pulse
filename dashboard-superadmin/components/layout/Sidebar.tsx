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
    ShieldAlert,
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
        icon: Building2,
        items: [
            { icon: Home,          label: 'Overview',      href: '/' },
            { icon: Building2,     label: 'Organizations', href: '/clients' },
            { icon: Users,         label: 'User Access',   href: '/users' },
            { icon: Radio,         label: 'Sensor Fleet',  href: '/sensors' },
        ]
    },
    {
        title: 'Threat Detection',
        icon: ShieldAlert,
        items: [
            { icon: AlertTriangle, label: 'Active Alerts', href: '/alerts' },
            { icon: Shield,        label: 'Signatures',    href: '/signatures' },
            { icon: ShieldCheck,   label: 'Sigma Review',  href: '/signatures/review' },
            { icon: ShieldAlert,   label: 'Exclusion Policy', href: '/exclusions' },
            { icon: BrainCircuit,  label: 'ML Engine',     href: '/models' },
        ]
    },
    {
        title: 'Analytics & Audit',
        icon: BarChart3,
        items: [
            { icon: FileText,      label: 'System Logs',   href: '/logs' },
            { icon: BarChart3,     label: 'Reports',       href: '/reports' },
            { icon: DollarSign,    label: 'Finance',       href: '/finance' },
            { icon: Activity,      label: 'Platform Health',href: '/health' },
        ]
    },
    {
        title: 'System & Policy',
        icon: Settings,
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

    const [activeGroupIndex, setActiveGroupIndex] = useState(0);
    const [hoveredGroupIndex, setHoveredGroupIndex] = useState<number | null>(null);

    // Sync active group index when pathname changes
    useEffect(() => {
        const index = menuGroups.findIndex(group => 
            group.items.some(item => 
                pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href))
            )
        );
        if (index !== -1) {
            setActiveGroupIndex(index);
        }
    }, [pathname]);

    const currentExpandedIndex = hoveredGroupIndex !== null ? hoveredGroupIndex : activeGroupIndex;

    const handleLogout = () => {
        clearAuth();
        router.push('/login');
    };

    return (
        <aside
            className="fixed left-4 top-1/2 -translate-y-1/2 w-14 hover:w-60 h-fit flex flex-col z-40 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] bg-[var(--sidebar-bg)] border border-border-primary/50 rounded-2xl shadow-xl overflow-hidden py-4 group"
            style={{
                borderLeft: '3px solid rgba(103,192,144,0.3)',
            }}
            onMouseLeave={() => setHoveredGroupIndex(null)}
        >
            {/* Navigation */}
            <nav className="overflow-y-auto overflow-x-hidden px-2 space-y-2 scrollbar-none">
                {menuGroups.map((group, groupIdx) => {
                    const GroupIcon = group.icon;
                    const isExpanded = groupIdx === currentExpandedIndex;
                    return (
                        <div 
                            key={group.title} 
                            className="space-y-1"
                            onMouseEnter={() => setHoveredGroupIndex(groupIdx)}
                        >
                            {/* Group Header Button */}
                            <button
                                className={`w-full flex items-center justify-between h-9 px-3 rounded-lg transition-all duration-200 select-none ${
                                    isExpanded 
                                    ? 'bg-white/5 font-semibold' 
                                    : 'hover:bg-white/5 hover:text-white'
                                }`}
                                style={{
                                    color: isExpanded ? 'var(--color-sage)' : 'rgba(255, 255, 255, 0.55)'
                                }}
                            >
                                <div className="flex items-center gap-3">
                                    <span className="flex-shrink-0 flex items-center justify-center w-5 h-5">
                                        <GroupIcon size={16} />
                                    </span>
                                    <span className="text-[10px] font-bold uppercase tracking-wider whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none group-hover:pointer-events-auto">
                                        {group.title}
                                    </span>
                                </div>
                                <span className="hidden group-hover:block transition-transform duration-300">
                                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                </span>
                            </button>

                            {/* Sub-items (Accordion Content) */}
                            <AnimatePresence initial={false}>
                                {isExpanded && (
                                    <motion.ul
                                        initial={{ height: 0, opacity: 0 }}
                                        animate={{ height: 'auto', opacity: 1 }}
                                        exit={{ height: 0, opacity: 0 }}
                                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                                        className="overflow-hidden space-y-0.5"
                                    >
                                        {group.items.map((item) => {
                                            const Icon = item.icon;
                                            const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
                                            return (
                                                <li key={item.href}>
                                                    <Link
                                                        href={item.href}
                                                        className={`sidebar-link flex items-center h-8 px-3 rounded-lg gap-3 transition-colors ${
                                                            isActive ? 'active' : ''
                                                        }`}
                                                    >
                                                        <span className="flex-shrink-0 flex items-center justify-center w-5 h-5 pl-1 group-hover:pl-0 transition-all duration-300">
                                                            <Icon size={15} />
                                                        </span>
                                                        <span className="text-xs font-semibold whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none group-hover:pointer-events-auto">
                                                            {item.label}
                                                        </span>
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
            </nav>

            {/* Footer */}
            <div className="px-2 pt-4 space-y-1 border-t border-white/5 flex-shrink-0">
                <Link
                    href="/help"
                    className={`sidebar-link flex items-center h-8 px-3 rounded-lg gap-3 transition-colors ${
                        pathname.startsWith('/help') ? 'active' : ''
                    }`}
                >
                    <span className="flex-shrink-0 flex items-center justify-center w-5 h-5">
                        <HelpCircle size={16} />
                    </span>
                    <span className="text-xs font-semibold whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none group-hover:pointer-events-auto">
                        Documentation
                    </span>
                </Link>
                
                <button
                    onClick={handleLogout}
                    className="w-full flex items-center h-8 px-3 rounded-lg gap-3 transition-colors hover:bg-red-500/10 hover:text-red-400 cursor-pointer"
                    style={{
                        color: 'rgba(255, 255, 255, 0.55)'
                    }}
                >
                    <span className="flex-shrink-0 flex items-center justify-center w-5 h-5 text-inherit">
                        <LogOut size={16} />
                    </span>
                    <span className="text-xs font-semibold whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none group-hover:pointer-events-auto">
                        Logout
                    </span>
                </button>
            </div>
        </aside>
    );
}
