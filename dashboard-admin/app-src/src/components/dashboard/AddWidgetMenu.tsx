// @ts-nocheck
'use client';

import {
    X,
    Plus,
    AlertTriangle,
    ShieldAlert,
    Radio,
    Activity,
    LineChart,
    PieChart,
    List,
    Globe,
    Clock,
    Server,
    CheckCircle,
    LayoutGrid
} from 'lucide-react';
import { WIDGET_REGISTRY, WidgetType } from '@/lib/dashboard-config';
import { useTranslation } from '@/i18n/provider';
import styles from './AddWidgetMenu.module.css';

interface AddWidgetMenuProps {
    isOpen: boolean;
    onClose: () => void;
    onAddWidget: (type: WidgetType) => void;
    disabledWidgets?: Set<WidgetType>;
}

const WIDGET_ICONS: Record<WidgetType, React.ReactNode> = {
    'alerts-kpi': <AlertTriangle size={24} />,
    'critical-kpi': <ShieldAlert size={24} />,
    'sensors-kpi': <Radio size={24} />,
    'events-kpi': <Activity size={24} />,
    'traffic-chart': <LineChart size={24} />,
    'threat-distribution': <PieChart size={24} />,
    'priority-threats': <List size={24} />,
    'network-health': <Globe size={24} />, // Changed to Globe for network
    'clock': <Clock size={24} />,
    'system-health': <Server size={24} />,
    'security-score': <CheckCircle size={24} />,
    'security-status': <ShieldAlert size={24} />,
    'active-threats': <AlertTriangle size={24} />,
    'alerts-timeline': <LineChart size={24} />,
    'anomaly-score': <Activity size={24} />,
    'top-talkers': <List size={24} />,
    'suspicious-processes': <List size={24} />,
    'ai-insight': <Activity size={24} />,
    'security-digest': <List size={24} />,
    'recommended-actions': <CheckCircle size={24} />,
    'ml-threat-classes': <PieChart size={24} />,
};

export default function AddWidgetMenu({
    isOpen,
    onClose,
    onAddWidget,
    disabledWidgets = new Set()
}: AddWidgetMenuProps) {
    const { t } = useTranslation();
    if (!isOpen) return null;

    const widgets = Object.values(WIDGET_REGISTRY);
    const categories = {
        kpi: widgets.filter(w => w.category === 'kpi'),
        chart: widgets.filter(w => w.category === 'chart'),
        info: widgets.filter(w => w.category === 'info')
    };

    const handleAdd = (type: WidgetType) => {
        onAddWidget(type);
        // Optional: Close on add? For now let's keep it open to add multiple.
    };

    return (
        <div className={styles.overlay} onClick={onClose}>
            <div className={styles.modal} onClick={e => e.stopPropagation()}>
                <div className={styles.header}>
                    <div className={styles.headerContent}>
                        <div className={styles.headerIcon}>
                            <LayoutGrid size={24} />
                        </div>
                        <div>
                            <h2 className={styles.title}>Widget Library</h2>
                            <p className={styles.subtitle}>Customize your dashboard with specialized components</p>
                        </div>
                    </div>
                    <button className={styles.closeBtn} onClick={onClose}>
                        <X size={20} />
                    </button>
                </div>

                <div className={styles.content}>
                    {Object.entries(categories).map(([category, categoryWidgets]) => (
                        <div key={category} className={styles.category}>
                            <div className={styles.categoryTitleWrapper}>
                                <h3 className={styles.categoryTitle}>
                                    {t(`widgets.categories.${category}`)}
                                </h3>
                                <div className={styles.line}></div>
                            </div>

                            <div className={styles.grid}>
                                {categoryWidgets.map((widget) => {
                                    const isDisabled = disabledWidgets.has(widget.type);
                                    return (
                                        <div
                                            key={widget.type}
                                            className={`${styles.card} ${isDisabled ? styles.disabled : ''}`}
                                            onClick={() => !isDisabled && handleAdd(widget.type)}
                                        >
                                            <div className={styles.iconBox}>
                                                {WIDGET_ICONS[widget.type]}
                                            </div>
                                            <div className={styles.cardContent}>
                                                <div className={styles.cardHeader}>
                                                    <h4 className={styles.widgetName}>{t(`widgets.${widget.type.replace(/-/g, '')}.name`)}</h4>
                                                    <span className={styles.widgetSize}>
                                                        {widget.defaultSize.w}×{widget.defaultSize.h}
                                                    </span>
                                                </div>
                                                <p className={styles.widgetDescription}>{t(`widgets.${widget.type.replace(/-/g, '')}.description`)}</p>
                                            </div>
                                            <button
                                                className={styles.addBtn}
                                                disabled={isDisabled}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleAdd(widget.type);
                                                }}
                                            >
                                                {isDisabled ? <CheckCircle size={16} /> : <Plus size={16} />}
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>

                <div className={styles.footer}>
                    <p>Select a widget to add it to the dashboard. You can resize and move them in Edit Mode.</p>
                </div>
            </div>
        </div>
    );
}
