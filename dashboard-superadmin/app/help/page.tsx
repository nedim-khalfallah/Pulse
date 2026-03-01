'use client';

import { useState } from 'react';
import { HelpCircle, ChevronDown, ChevronRight, Book, ExternalLink, Mail } from 'lucide-react';

const faqs = [
    {
        q: 'How do I add a new client organization?',
        a: 'Navigate to the Clients page and click "Add Client". Fill in the organization details, select a plan, and save. An API key will be generated automatically for sensor registration.',
    },
    {
        q: 'How does sensor auto-registration work?',
        a: 'Sensors automatically register themselves when first connected using the client API key. The sensor posts hardware + network metadata to /api/v1/sensors/auto-register and receives a unique sensor ID.',
    },
    {
        q: 'What are the alert severity levels?',
        a: 'Alerts are classified as Critical, High, Medium, or Low based on the matched detection signature. Critical alerts indicate imminent threats requiring immediate attention.',
    },
    {
        q: 'How do I export alert data?',
        a: 'On the Alerts page, use the "Export CSV" button to download all currently filtered alerts as a CSV file. You can filter by client, severity, or search before exporting.',
    },
    {
        q: 'How do I reset a user password?',
        a: 'Go to Users, find the user, and click the action menu. Select "Reset Password" and enter a new temporary password. The user will be prompted to change it on next login.',
    },
    {
        q: 'What is the difference between system logs and audit logs?',
        a: 'System logs capture network telemetry events from sensors. Audit logs capture user and configuration change events such as logins, user creation, and config updates.',
    },
];

const docs = [
    { title: 'API Documentation', description: 'Full REST API reference for sensor integration', href: '/api/docs', icon: Book },
    { title: 'Sensor Setup Guide', description: 'Step-by-step guide for deploying sensors', href: '#', icon: ExternalLink },
    { title: 'Detection Signatures', description: 'Understanding and managing threat signatures', href: '#', icon: ExternalLink },
    { title: 'Contact Support', description: 'Reach our team for enterprise assistance', href: 'mailto:support@vetraguard.io', icon: Mail },
];

export default function HelpPage() {
    const [openFaq, setOpenFaq] = useState<number | null>(null);

    return (
        <div className="space-y-8">
            <div>
                <h1 className="text-3xl font-bold text-text-primary">Help & Documentation</h1>
                <p className="text-text-secondary mt-1">Resources, FAQs, and support information</p>
            </div>

            {/* Quick Links */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {docs.map((doc) => {
                    const Icon = doc.icon;
                    return (
                        <a
                            key={doc.title}
                            href={doc.href}
                            className="card p-5 flex flex-col gap-3 hover:bg-bg-tertiary transition-colors group"
                        >
                            <div className="p-2.5 rounded-[var(--radius-md)] bg-bg-tertiary w-fit">
                                <Icon size={18} className="text-text-secondary group-hover:text-text-primary transition-colors" />
                            </div>
                            <div>
                                <h3 className="font-semibold text-text-primary text-sm">{doc.title}</h3>
                                <p className="text-xs text-text-tertiary mt-1">{doc.description}</p>
                            </div>
                        </a>
                    );
                })}
            </div>

            {/* FAQs */}
            <div className="card overflow-hidden">
                <div className="px-6 py-4 border-b border-border-subtle">
                    <h2 className="text-lg font-bold text-text-primary flex items-center gap-2">
                        <HelpCircle size={20} /> Frequently Asked Questions
                    </h2>
                </div>
                <div className="divide-y divide-border-subtle">
                    {faqs.map((faq, i) => (
                        <div key={i}>
                            <button
                                className="w-full flex items-center justify-between px-6 py-4 text-left hover:bg-bg-tertiary/40 transition-colors cursor-pointer"
                                onClick={() => setOpenFaq(openFaq === i ? null : i)}
                            >
                                <span className="font-medium text-text-primary text-sm">{faq.q}</span>
                                {openFaq === i
                                    ? <ChevronDown size={16} className="text-text-secondary flex-shrink-0" />
                                    : <ChevronRight size={16} className="text-text-secondary flex-shrink-0" />
                                }
                            </button>
                            {openFaq === i && (
                                <div className="px-6 pb-4 text-sm text-text-secondary leading-relaxed">
                                    {faq.a}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            {/* System Info */}
            <div className="card p-6">
                <h2 className="text-lg font-bold text-text-primary mb-4">System Information</h2>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                        { label: 'Platform', value: 'VetraGuard v2.0' },
                        { label: 'Backend', value: 'NestJS / Node.js' },
                        { label: 'Database', value: 'PostgreSQL' },
                        { label: 'Support', value: 'support@vetraguard.io' },
                    ].map(item => (
                        <div key={item.label} className="bg-bg-tertiary rounded-[var(--radius-md)] p-4">
                            <p className="text-xs text-text-tertiary uppercase font-semibold">{item.label}</p>
                            <p className="text-sm text-text-primary mt-1 font-medium">{item.value}</p>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
