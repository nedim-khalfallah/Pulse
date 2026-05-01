'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
    Home,
    Users,
    Building2,
    Radio,
    Shield,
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
} from 'lucide-react';
import { motion } from 'framer-motion';
import { clearAuth } from '@/lib/api-client';

const menuItems = [
    { icon: Home, label: 'Overview', href: '/' },
    { icon: Building2, label: 'Clients', href: '/clients' },
    { icon: Users, label: 'Users', href: '/users' },
    { icon: Radio, label: 'Sensors', href: '/sensors' },
    { icon: Shield, label: 'Signatures', href: '/signatures' },
    { icon: AlertTriangle, label: 'Alerts', href: '/alerts' },
    { icon: BrainCircuit, label: 'ML Models', href: '/models' },
    { icon: FileText, label: 'Logs', href: '/logs' },
    { icon: BarChart3, label: 'Reports', href: '/reports' },
    { icon: DollarSign, label: 'Finance', href: '/finance' },
    { icon: Activity, label: 'Health', href: '/health' },
    { icon: Bell, label: 'Integrations', href: '/integrations' },
    { icon: Bell, label: 'Notifications', href: '/notifications' },
    { icon: Settings, label: 'Config', href: '/config' },
    { icon: HelpCircle, label: 'Help', href: '/help' },
];

export default function Sidebar() {
    const pathname = usePathname();
    const router = useRouter();

    const handleLogout = () => {
        clearAuth();
        router.push('/login');
    };

    return (
        <aside className="fixed left-0 top-[var(--navbar-height)] bottom-0 w-[var(--sidebar-width)] bg-bg-secondary border-r border-border-primary flex flex-col z-40">

            {/* Navigation */}
            <nav className="flex-1 overflow-y-auto py-6 px-4 custom-scrollbar">
                <div className="mb-6 px-2">
                    <span className="text-[10px] font-bold text-text-tertiary uppercase tracking-wider">Main Menu</span>
                </div>

                <ul className="space-y-1">
                    {menuItems.map((item) => {
                        const Icon = item.icon;
                        const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));

                        return (
                            <li key={item.href}>
                                <Link
                                    href={item.href}
                                    className={`
                    relative flex items-center gap-3 px-3 py-2.5 rounded-[var(--radius-md)] transition-all duration-200 group
                    ${isActive
                                            ? 'text-text-primary bg-transparent'
                                            : 'text-text-secondary hover:text-text-primary hover:bg-bg-tertiary'
                                        }
                  `}
                                >
                                    {isActive && (
                                        <motion.div
                                            layoutId="activeNav"
                                            className="absolute inset-0 bg-bg-tertiary rounded-[var(--radius-md)] border-l-2 border-text-primary z-[-1]"
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            transition={{ duration: 0.2 }}
                                        />
                                    )}
                                    <span className={`flex items-center justify-center transition-colors ${isActive ? 'text-text-primary' : 'text-text-secondary group-hover:text-text-primary'}`}>
                                        <Icon size={20} />
                                    </span>
                                    <span className="font-medium text-sm tracking-wide">{item.label}</span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            </nav>

            {/* Footer with Logout */}
            <div className="p-4 border-t border-border-subtle space-y-2">
                <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-[var(--radius-md)] text-text-secondary hover:text-red-400 hover:bg-bg-tertiary transition-all duration-200 text-sm font-medium cursor-pointer"
                >
                    <LogOut size={18} />
                    Logout
                </button>
                <p className="text-center text-xs text-text-tertiary">Pulse v2.0</p>
            </div>
        </aside>
    );
}
