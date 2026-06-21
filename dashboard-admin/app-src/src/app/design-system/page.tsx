'use client';

import { useState } from 'react';
import { 
    AlertTriangle, 
    Radio, 
    ShieldCheck, 
    ShieldAlert, 
    Activity, 
    Flame, 
    Clock, 
    Check, 
    ChevronDown, 
    Server, 
    Zap, 
    Cpu, 
    Monitor,
    BookOpen,
    Sparkles,
    CheckCircle2,
    XCircle,
    Copy,
    ExternalLink
} from 'lucide-react';
import Badge from '@/components/ui/Badge';
import styles from './design-system.module.css';

export default function DesignSystemPage() {
    const [copiedToken, setCopiedToken] = useState<string | null>(null);

    const handleCopy = (text: string, token: string) => {
        navigator.clipboard.writeText(text);
        setCopiedToken(token);
        setTimeout(() => setCopiedToken(null), 1500);
    };

    // Color Swatches data
    const colorSwatches = [
        { name: 'Mint', token: 'var(--color-mint)', hex: '#AAFFC7', desc: 'Highlights, success state accents, active nav background in light mode.', lightBg: '#AAFFC7', textOnDark: '#124170' },
        { name: 'Sage', token: 'var(--color-sage)', hex: '#67C090', desc: 'Primary interactive components, active buttons, charts fill series #1.', lightBg: '#67C090', textOnDark: '#124170' },
        { name: 'Teal', token: 'var(--color-teal)', hex: '#215B63', desc: 'Headers, section titles, active nav backgrounds in dark mode.', lightBg: '#215B63', textOnDark: '#FFFFFF' },
        { name: 'Navy', token: 'var(--color-navy)', hex: '#124170', desc: 'Primary body text on light backgrounds, deep backgrounds in dark mode.', lightBg: '#124170', textOnDark: '#FFFFFF' },
        { name: 'Light Page Bg', token: 'var(--bg-primary) (Light)', hex: '#F7FAFA', desc: 'Page-level background in Light Mode.', lightBg: '#F7FAFA', textOnDark: '#124170' },
        { name: 'Dark Page Bg', token: 'var(--bg-primary) (Dark)', hex: '#0C2D45', desc: 'Page-level background in Dark Mode (deeper than Navy).', lightBg: '#0C2D45', textOnDark: '#FFFFFF' }
    ];

    // Typography hierarchy data
    const typographyData = [
        { level: 'H1', font: 'DM Serif Display', size: '40px', weight: '400', usage: 'Page-level titles (e.g. Defense Control Panel)', styleClass: 'h1' },
        { level: 'H2', font: 'DM Serif Display', size: '28px', weight: '400', usage: 'Section titles (e.g. System Metrics, Trends)', styleClass: 'h2' },
        { level: 'H3', font: 'Neue Haas Grotesk', size: '20px', weight: '500', usage: 'Card Headers, primary group labels', styleClass: 'h3' },
        { level: 'Body', font: 'Lato', size: '15px', weight: '400', usage: 'General paragraph copies, help descriptions', styleClass: 'body' },
        { level: 'Label / Badge', font: 'Lato', size: '11px', weight: '700', usage: 'Status pills, badge headers, small capital labels', styleClass: 'label' },
        { level: 'Data Cells', font: 'Neue Haas Grotesk', size: '13px', weight: '400', usage: 'Tables data rows, metrics numeric cells', styleClass: 'data' }
    ];

    // Spacing scale data
    const spacingData = [
        { token: 'var(--space-1)', value: '4px', desc: 'Icon padding, tight inline gaps, badge margin' },
        { token: 'var(--space-2)', value: '8px', desc: 'Dropdown spacing, element labels, small margins' },
        { token: 'var(--space-3)', value: '12px', desc: 'Component row borders padding, sensor details' },
        { token: 'var(--space-4)', value: '16px', desc: 'Card internal padding, standard gaps' },
        { token: 'var(--space-6)', value: '24px', desc: 'Dashboard grid layout gaps, outer page margins' },
        { token: 'var(--space-8)', value: '32px', desc: 'Main section rhythm' }
    ];

    return (
        <div className={styles.container}>
            {/* ── Header ──────────────────────────────────────────────────── */}
            <header className={styles.header}>
                <h1 className={styles.title}>Brand Design System Documentation</h1>
                <p className={styles.subtitle}>
                    Visual language standards, typography, spacing, UI component states, and motion specs for VetraGuard.
                </p>
            </header>

            {/* ── Section 1: Color Palette ────────────────────────────────── */}
            <section className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    <Sparkles size={20} style={{ color: 'var(--color-sage)' }} />
                    1. Brand Colors & Swatches
                </h2>
                <p className={styles.subtitle} style={{ marginBottom: '12px' }}>
                    Click on a swatch to copy the CSS variable token to your clipboard.
                </p>
                <div className={styles.grid}>
                    {colorSwatches.map(color => (
                        <div 
                            key={color.token} 
                            className={styles.swatchCard}
                            onClick={() => handleCopy(color.token, color.token)}
                            style={{ cursor: 'pointer' }}
                        >
                            <div className={styles.swatchColor} style={{ backgroundColor: color.lightBg, color: color.textOnDark }}>
                                <span className={styles.copyBadge}>
                                    {copiedToken === color.token ? 'Copied!' : 'Click to Copy'}
                                </span>
                            </div>
                            <div className={styles.swatchDetails}>
                                <span className={styles.swatchName}>{color.name}</span>
                                <span className={styles.swatchToken}>{color.token}</span>
                                <span className={styles.swatchHex}>{color.hex}</span>
                                <p className={styles.swatchDesc}>{color.desc}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </section>

            {/* ── Section 2: Typography ───────────────────────────────────── */}
            <section className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    <BookOpen size={20} style={{ color: 'var(--color-sage)' }} />
                    2. Typography System
                </h2>
                <div className={styles.tableCard}>
                    <table className={styles.table}>
                        <thead>
                            <tr>
                                <th>Role</th>
                                <th>Font Family</th>
                                <th>Size / Line Height</th>
                                <th>Usage Context</th>
                                <th>Live Preview</th>
                            </tr>
                        </thead>
                        <tbody>
                            {typographyData.map(type => (
                                <tr key={type.level}>
                                    <td className={styles.fontName}>{type.level}</td>
                                    <td>
                                        <div className={styles.fontToken}>{type.font}</div>
                                        <span style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}>
                                            {type.font.includes('Serif') ? 'var(--font-display)' : type.font.includes('Haas') ? 'var(--font-data)' : 'var(--font-sans)'}
                                        </span>
                                    </td>
                                    <td className={styles.fontSize}>{type.size} / 1.4</td>
                                    <td style={{ fontSize: '13px', color: 'var(--text-muted)', maxWidth: '240px' }}>{type.usage}</td>
                                    <td>
                                        {type.level === 'H1' && <h1 style={{ fontSize: '28px', margin: 0 }}>VetraGuard Title</h1>}
                                        {type.level === 'H2' && <h2 style={{ fontSize: '20px', margin: 0 }}>Section Title</h2>}
                                        {type.level === 'H3' && <h3 style={{ fontSize: '16px', margin: 0 }}>Card Metric Label</h3>}
                                        {type.level === 'Body' && <p style={{ fontSize: '14px', margin: 0, lineHeight: 1.4 }}>Security details text</p>}
                                        {type.level === 'Label / Badge' && <span style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px' }}>CRITICAL STATE</span>}
                                        {type.level === 'Data Cells' && <span style={{ fontSize: '12px', fontFamily: 'monospace' }}>192.168.1.104</span>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>

            {/* ── Section 3: Spacing & Sizing Scale ───────────────────────── */}
            <section className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    <Clock size={20} style={{ color: 'var(--color-sage)' }} />
                    3. Spacing scale (Base-4 Grid)
                </h2>
                <div className={styles.grid}>
                    {spacingData.map((space, idx) => {
                        const widthPx = (idx + 1) * 20;
                        return (
                            <div key={space.token} className={styles.spacingRow}>
                                <div style={{ minWidth: '130px' }}>
                                    <div className={styles.swatchName}>{space.token}</div>
                                    <div className={styles.swatchHex}>{space.value}</div>
                                </div>
                                <div className={styles.spacingBarContainer}>
                                    <div className={styles.spacingBar} style={{ width: `${widthPx}px` }} />
                                </div>
                                <span style={{ fontSize: '12px', color: 'var(--text-tertiary)', maxWidth: '200px' }}>
                                    {space.desc}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </section>

            {/* ── Section 4: Card Component Specifications ────────────────── */}
            <section className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    <Shield size={20} style={{ color: 'var(--color-sage)' }} />
                    4. Layout Components Specs
                </h2>
                <div className={styles.grid} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))' }}>
                    <div className={styles.cardShowcase}>
                        <h3 className={styles.fontName} style={{ fontSize: '16px' }}>Card Layout Spec</h3>
                        <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                            Used for all widgets and page segments. White surface in Light Mode, deep Navy in Dark Mode.
                        </p>
                        <div className={styles.codeBlock}>
                            {`.card {
    background: var(--bg-secondary);
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-md); /* 8px */
    padding: var(--space-4); /* 16px */
    box-shadow: var(--shadow-sm);
}`}
                        </div>
                        <div style={{ padding: '12px', border: '1px solid var(--border-primary)', borderRadius: 'var(--radius-md)', background: 'var(--bg-secondary)', boxShadow: 'var(--shadow-sm)' }}>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>CARD PREVIEW</span>
                            <h4 style={{ margin: '4px 0 0 0', fontFamily: 'var(--font-data)', fontSize: '14px', color: 'var(--text-primary)' }}>Standard Card Layout</h4>
                        </div>
                    </div>

                    <div className={styles.cardShowcase}>
                        <h3 className={styles.fontName} style={{ fontSize: '16px' }}>KPI Card Spec (Left-Aligned)</h3>
                        <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                            Layout used for overview statistics cards. Numbers take display weight while labels reside at the top.
                        </p>
                        <div style={{ padding: '16px', border: '1px solid var(--border-primary)', borderRadius: 'var(--radius-md)', background: 'var(--bg-secondary)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>PROTECTION SENSORS</span>
                                <Radio size={16} style={{ color: 'var(--color-sage)' }} />
                            </div>
                            <span style={{ fontFamily: 'var(--font-display)', fontSize: '32px', color: 'var(--text-primary)', lineHeight: 1.1 }}>5 / 6</span>
                            <span style={{ fontSize: '12px', color: 'var(--text-tertiary)' }}>5 Nodes active on telemetry channel</span>
                        </div>
                        <p style={{ fontSize: '12px', color: 'var(--text-tertiary)', fontStyle: 'italic' }}>
                            Rule: Align everything to the left side of the card container. Titles must sit on top.
                        </p>
                    </div>
                </div>
            </section>

            {/* ── Section 5: Interactive Component Playpen ────────────────── */}
            <section className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    <Activity size={20} style={{ color: 'var(--color-sage)' }} />
                    5. Interactive Components & States
                </h2>
                <div className={styles.componentShowcase}>
                    {/* Buttons */}
                    <div className={styles.compRow}>
                        <span className={styles.compLabel}>Button Primary</span>
                        <button className="btn btn-primary">Primary Action</button>
                        <span className={styles.fontToken}>.btn-primary (background: #67C090)</span>
                    </div>

                    <div className={styles.compRow}>
                        <span className={styles.compLabel}>Button Secondary</span>
                        <button className="btn btn-secondary">Secondary Action</button>
                        <span className={styles.fontToken}>.btn-secondary (border: Teal)</span>
                    </div>

                    <div className={styles.compRow}>
                        <span className={styles.compLabel}>Button Danger</span>
                        <button className="btn btn-danger">Isolate Sensor</button>
                        <span className={styles.fontToken}>.btn-danger (border: red)</span>
                    </div>

                    <div className={styles.actionDivider}></div>

                    {/* Status Badges */}
                    <div className={styles.compRow}>
                        <span className={styles.compLabel}>Severity Badges</span>
                        <Badge variant="critical">CRITICAL</Badge>
                        <Badge variant="high">HIGH</Badge>
                        <Badge variant="medium">MEDIUM</Badge>
                        <Badge variant="low">LOW</Badge>
                    </div>

                    <div className={styles.compRow}>
                        <span className={styles.compLabel}>Agent Status</span>
                        <Badge variant="online">ONLINE</Badge>
                        <Badge variant="offline">OFFLINE</Badge>
                        <Badge variant="degraded">DEGRADED</Badge>
                    </div>
                </div>
            </section>

            {/* ── Section 6: Motion & Interactions ────────────────────────── */}
            <section className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    <Flame size={20} style={{ color: 'var(--color-sage)' }} />
                    6. Motion & Animations
                </h2>
                <div className={styles.tableCard}>
                    <table className={styles.table}>
                        <thead>
                            <tr>
                                <th>Animation</th>
                                <th>CSS Definition</th>
                                <th>Usage Context</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td className={styles.fontName}>Page Fade In</td>
                                <td className={styles.fontToken}>{`animation: fadeIn 0.4s ease-out;`}</td>
                                <td style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                                    Applied to overview layouts to give an entry transition when users switch routes.
                                </td>
                            </tr>
                            <tr>
                                <td className={styles.fontName}>Interactive Scale</td>
                                <td className={styles.fontToken}>{`transform: scale(1.1) (on hover)`}</td>
                                <td style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                                    Applied to card icons and buttons on mouse-over to indicate clickability.
                                </td>
                            </tr>
                            <tr>
                                <td className={styles.fontName}>Transition Speed</td>
                                <td className={styles.fontToken}>{`transition: all var(--transition-fast) (200ms)`}</td>
                                <td style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                                    Standard duration used for dropdown panels, list selections, and popups.
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </section>

            {/* ── Section 7: Do's and Don'ts Checklist ────────────────────── */}
            <section className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    <ShieldCheck size={20} style={{ color: 'var(--color-sage)' }} />
                    7. Do's & Don'ts Checklist
                </h2>
                <div className={styles.doDontGrid}>
                    <div className={styles.doCard}>
                        <h3 className={styles.doTitle}>✅ DO</h3>
                        <ul className={styles.list}>
                            <li className={styles.listItem}>
                                <CheckCircle2 className={styles.checkIcon} size={16} />
                                <span>Use DM Serif Display font (var(--font-display)) ONLY for large metrics, number values, and page titles.</span>
                            </li>
                            <li className={styles.listItem}>
                                <CheckCircle2 className={styles.checkIcon} size={16} />
                                <span>Keep spacing margins aligned on the base-4 grid (8px, 16px, 24px).</span>
                            </li>
                            <li className={styles.listItem}>
                                <CheckCircle2 className={styles.checkIcon} size={16} />
                                <span>Color primary interactive buttons and success accents with Sage (#67C090).</span>
                            </li>
                            <li className={styles.listItem}>
                                <CheckCircle2 className={styles.checkIcon} size={16} />
                                <span>Use outlines for standard icons (Phosphor/Lucide) with a 1.5px stroke width.</span>
                            </li>
                        </ul>
                    </div>

                    <div className={styles.dontCard}>
                        <h3 className={styles.dontTitle}>❌ DON'T</h3>
                        <ul className={styles.list}>
                            <li className={styles.listItem}>
                                <XCircle className={styles.crossIcon} size={16} />
                                <span>Don't use DM Serif Display for general body copies or small table grid cells.</span>
                            </li>
                            <li className={styles.listItem}>
                                <XCircle className={styles.crossIcon} size={16} />
                                <span>Don't introduce off-brand colors (e.g. standard purple or bright red) outside the severity statuses.</span>
                            </li>
                            <li className={styles.listItem}>
                                <XCircle className={styles.crossIcon} size={16} />
                                <span>Don't mix outlined icons and filled icons in the same list or table components.</span>
                            </li>
                            <li className={styles.listItem}>
                                <XCircle className={styles.crossIcon} size={16} />
                                <span>Don't use pure black for dark mode page background; use var(--bg-primary) (#0C2D45).</span>
                            </li>
                        </ul>
                    </div>
                </div>
            </section>
        </div>
    );
}
