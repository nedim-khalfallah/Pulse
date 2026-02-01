'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    Home,
    Users,
    Radio,
    Shield,
    Settings,
    AlertTriangle,
    FileText,
    DollarSign,
    Activity,
    Bell,
    LogOut
} from 'lucide-react';
import { motion } from 'framer-motion';

const menuItems = [
    { icon: Home, label: 'Overview', href: '/' },
    { icon: Users, label: 'Users', href: '/users' },
    { icon: Radio, label: 'Sensors', href: '/sensors' },
    { icon: Shield, label: 'Signatures', href: '/signatures' },
    { icon: AlertTriangle, label: 'Alerts', href: '/alerts' },
    { icon: FileText, label: 'Logs', href: '/logs' },
    { icon: DollarSign, label: 'Finance', href: '/finance' },


    { icon: Activity, label: 'Health', href: '/health' },
    { icon: Bell, label: 'Integrations', href: '/integrations' },
];

export default function Sidebar() {
    const pathname = usePathname();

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

            {/* Footer / Version */}
            <div className="p-6 border-t border-border-subtle">
                <div className="text-center">
                    <p className="text-xs text-text-tertiary">VetraGuard v2.0</p>
                </div>
            </div>
        </aside>
    );
}
