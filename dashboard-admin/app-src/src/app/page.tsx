// @ts-nocheck
'use client';

import { useState, useEffect, useMemo } from 'react';
import ReactGridLayout, { Layout, useContainerWidth } from 'react-grid-layout';
import { Plus, Save } from 'lucide-react';
import { useTranslation } from '@/i18n/provider';
import {
  LayoutItem,
  WidgetType,
  DEFAULT_LAYOUT,
  LAYOUT_PRESETS,
  PresetType,
  WIDGET_REGISTRY,
  saveLayout,
  loadLayout,
  generateWidgetId,
  saveCustomLayout,
  loadCustomLayouts,
  deleteCustomLayout,
  CustomLayout
} from '@/lib/dashboard-config';

// Widget imports
import AlertsKPI from '@/components/widgets/AlertsKPI';
import CriticalKPI from '@/components/widgets/CriticalKPI';
import SensorsKPI from '@/components/widgets/SensorsKPI';
import EventsKPI from '@/components/widgets/EventsKPI';
import TrafficChartWidget from '@/components/widgets/TrafficChartWidget';
import ThreatDistributionWidget from '@/components/widgets/ThreatDistributionWidget';
import PriorityThreatsWidget from '@/components/widgets/PriorityThreatsWidget';
import NetworkHealthWidget from '@/components/widgets/NetworkHealthWidget';
import ClockWidget from '@/components/widgets/ClockWidget';
import SystemHealthWidget from '@/components/widgets/SystemHealthWidget';
import SecurityScoreWidget from '@/components/widgets/SecurityScoreWidget';
import SecurityStatusWidget from '@/components/widgets/SecurityStatusWidget';
import ActiveThreatsWidget from '@/components/widgets/ActiveThreatsWidget';
import AlertsTimelineWidget from '@/components/widgets/AlertsTimelineWidget';
import AnomaliesWidget from '@/components/widgets/AnomaliesWidget';
import TopTalkersWidget from '@/components/widgets/TopTalkersWidget';
import SuspiciousProcessesWidget from '@/components/widgets/SuspiciousProcessesWidget';
import AiInsightWidget from '@/components/widgets/AiInsightWidget';
import SecurityDigestWidget from '@/components/widgets/SecurityDigestWidget';
import RecommendedActionsWidget from '@/components/widgets/RecommendedActionsWidget';
import MlThreatClassWidget from '@/components/widgets/MlThreatClassWidget';

// Dashboard UI components
import WidgetContainer from '@/components/dashboard/WidgetContainer';
import ModeToggle from '@/components/dashboard/ModeToggle';
import AddWidgetMenu from '@/components/dashboard/AddWidgetMenu';
import SaveLayoutModal from '@/components/dashboard/SaveLayoutModal';

import styles from './page.module.css';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';

// Widget component mapping
const WIDGET_COMPONENTS: Record<WidgetType, React.ComponentType> = {
  'alerts-kpi': AlertsKPI,
  'critical-kpi': CriticalKPI,
  'sensors-kpi': SensorsKPI,
  'events-kpi': EventsKPI,
  'traffic-chart': TrafficChartWidget,
  'threat-distribution': ThreatDistributionWidget,
  'priority-threats': PriorityThreatsWidget,
  'network-health': NetworkHealthWidget,
  'clock': ClockWidget,
  'system-health': SystemHealthWidget,
  'security-score': SecurityScoreWidget,
  'security-status': SecurityStatusWidget,
  'active-threats': ActiveThreatsWidget,
  'alerts-timeline': AlertsTimelineWidget,
  'anomaly-score': AnomaliesWidget,
  'top-talkers': TopTalkersWidget,
  'suspicious-processes': SuspiciousProcessesWidget,
  'ai-insight': AiInsightWidget,
  'security-digest': SecurityDigestWidget,
  'recommended-actions': RecommendedActionsWidget,
  'ml-threat-classes': MlThreatClassWidget,
};

export default function DashboardPage() {
  const [isEditMode, setIsEditMode] = useState(false);
  const [layout, setLayout] = useState<LayoutItem[]>(DEFAULT_LAYOUT);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [isTemplateMenuOpen, setIsTemplateMenuOpen] = useState(false);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [customLayouts, setCustomLayouts] = useState<CustomLayout[]>([]);
  const [currentLayoutName, setCurrentLayoutName] = useState<string>('Morning Briefing');
  const { width, containerRef } = useContainerWidth();
  const { t } = useTranslation();

  // Load saved layout on mount
  useEffect(() => {
    const savedLayout = loadLayout();
    if (savedLayout) {
      setLayout(savedLayout);
    }
    const savedName = localStorage.getItem('vetraguard-current-layout-name');
    if (savedName) {
      setCurrentLayoutName(savedName);
    }
    setCustomLayouts(loadCustomLayouts());
    setMounted(true);
  }, []);

  const loadPreset = (preset: PresetType) => {
    const newLayout = LAYOUT_PRESETS[preset].layout;
    setLayout(newLayout);
    saveLayout(newLayout);
    const name = LAYOUT_PRESETS[preset].name;
    setCurrentLayoutName(name);
    localStorage.setItem('vetraguard-current-layout-name', name);
    setIsTemplateMenuOpen(false);
  };

  const handleSaveCustomLayout = (name: string) => {
    saveCustomLayout(name, layout);
    setCustomLayouts(loadCustomLayouts());
    setCurrentLayoutName(name);
    localStorage.setItem('vetraguard-current-layout-name', name);
    setIsSaveModalOpen(false);
  };

  const loadCustomLayout = (name: string) => {
    const custom = customLayouts.find(l => l.name === name);
    if (custom) {
      setLayout(custom.layout);
      saveLayout(custom.layout);
      setCurrentLayoutName(name);
      localStorage.setItem('vetraguard-current-layout-name', name);
      setIsTemplateMenuOpen(false);
    }
  };

  const handleDeleteCustomLayout = (name: string) => {
    deleteCustomLayout(name);
    const updated = loadCustomLayouts();
    setCustomLayouts(updated);
    if (currentLayoutName === name) {
      const defaultName = 'Morning Briefing';
      setCurrentLayoutName(defaultName);
      localStorage.setItem('vetraguard-current-layout-name', defaultName);
      setLayout(DEFAULT_LAYOUT);
      saveLayout(DEFAULT_LAYOUT);
    }
  };

  // Save layout when edit mode is toggled off
  const handleModeChange = (editMode: boolean) => {
    if (!editMode && isEditMode) {
      // Exiting edit mode - save layout
      saveLayout(layout);
    }
    setIsEditMode(editMode);
    setIsMenuOpen(false);
  };

  // Handle layout changes from react-grid-layout
  const handleLayoutChange = (newLayout: any) => {
    if (!isEditMode) return;

    const updatedLayout = layout.map(item => {
      const gridItem = newLayout.find((l: any) => l.i === item.i);
      if (gridItem) {
        return {
          ...item,
          x: (gridItem as any).x,
          y: (gridItem as any).y,
          w: (gridItem as any).w,
          h: (gridItem as any).h
        };
      }
      return item;
    });

    setLayout(updatedLayout);
  };

  // Add new widget
  const handleAddWidget = (type: WidgetType) => {
    const config = WIDGET_REGISTRY[type];
    const newWidget: LayoutItem = {
      i: generateWidgetId(type),
      type,
      x: 0,
      y: Infinity, // Add to bottom
      w: config.defaultSize.w,
      h: config.defaultSize.h
    };

    setLayout([...layout, newWidget]);
    setIsMenuOpen(false);
  };

  // Remove widget
  const handleRemoveWidget = (id: string) => {
    setLayout(layout.filter(item => item.i !== id));
  };

  // Convert layout to react-grid-layout format
  const gridLayout = useMemo(() => {
    return layout.map(item => ({
      i: item.i,
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
      minW: WIDGET_REGISTRY[item.type].minSize.w,
      minH: WIDGET_REGISTRY[item.type].minSize.h
    }));
  }, [layout]);

  if (!mounted) {
    return (
      <div className={styles.dashboard}>
        <div className={styles.loading}>{t('dashboard.loading')}</div>
      </div>
    );
  }

  return (
    <div className={styles.dashboard}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{t('dashboard.title')}</h1>
          <p className={styles.subtitle}>
            {t('dashboard.subtitle')}
            {!isEditMode && (
              <span style={{ marginLeft: '1rem', color: 'var(--text-tertiary)' }}>
                • {t('dashboard.layout')}: <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{currentLayoutName}</span>
              </span>
            )}
          </p>
        </div>
        <div className={styles.actions}>
          {isEditMode && (
            <>
              <button
                className={styles.addWidgetBtn}
                onClick={() => setIsMenuOpen(true)}
              >
                <Plus size={16} />
                {t('dashboard.addWidget')}
              </button>
              <button
                className={styles.addWidgetBtn}
                onClick={() => setIsSaveModalOpen(true)}
              >
                <Save size={16} />
                {t('dashboard.saveLayout')}
              </button>
              <div className={styles.templateSwitcher}>
                <button
                  className={styles.addWidgetBtn}
                  onClick={() => setIsTemplateMenuOpen(!isTemplateMenuOpen)}
                  style={{ background: 'var(--bg-elevated)' }}
                >
                  {t('dashboard.layoutTemplates')}
                </button>
                {isTemplateMenuOpen && (
                  <div className={styles.templateDropdown}>
                    <div className={styles.dropdownHeader}>System Presets</div>
                    {(Object.keys(LAYOUT_PRESETS) as PresetType[]).map((preset) => (
                      <button
                        key={preset}
                        className={styles.templateItem}
                        onClick={() => loadPreset(preset)}
                      >
                        {LAYOUT_PRESETS[preset].name}
                      </button>
                    ))}
                    
                    <div className={styles.dropdownHeader} style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--border-primary)' }}>Saved Layouts</div>
                    {customLayouts.length === 0 ? (
                      <div className={styles.emptySavedText}>No saved layouts</div>
                    ) : (
                      customLayouts.map((custom) => (
                        <div key={custom.name} className={styles.customLayoutItem}>
                          <button
                            className={styles.templateItem}
                            onClick={() => loadCustomLayout(custom.name)}
                            style={{ flex: 1, paddingRight: '4px' }}
                          >
                            📁 {custom.name}
                          </button>
                          <button
                            className={styles.deleteLayoutBtn}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCustomLayout(custom.name);
                            }}
                            title="Delete custom layout"
                          >
                            Delete
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </>
          )}
          <ModeToggle isEditMode={isEditMode} onChange={handleModeChange} />
        </div>
      </div>

      <div 
        ref={containerRef}
        className={`${styles.gridContainer} ${isEditMode ? styles.editMode : ''}`}
      >
        {width > 0 && (
          <ReactGridLayout
            className={styles.grid}
            layout={gridLayout}
            width={width}
            cols={12}
            rowHeight={100}
            isDraggable={isEditMode}
            isResizable={isEditMode}
            static={!isEditMode}
            onLayoutChange={handleLayoutChange}
            draggableHandle={`.${styles.dragHandle}`}
            margin={[16, 16]}
            containerPadding={[0, 0]}
            compactType="vertical"
            preventCollision={false}
            useCSSTransforms={true}
            isDroppable={false}
          >
            {layout.map((item) => {
              const WidgetComponent = WIDGET_COMPONENTS[item.type];
              const widgetConfig = WIDGET_REGISTRY[item.type];

              return (
                <div
                  key={item.i}
                  className={isEditMode ? styles.dragHandle : styles.staticWidget}
                  style={{ pointerEvents: isEditMode ? 'auto' : 'auto' }}
                >
                  <WidgetContainer
                    id={item.i}
                    title={t(`widgets.${item.type.replace(/-/g, '')}.name`).includes('widgets.') ? widgetConfig.name : t(`widgets.${item.type.replace(/-/g, '')}.name`)}
                    isEditMode={isEditMode}
                    onRemove={() => handleRemoveWidget(item.i)}
                  >
                    <WidgetComponent />
                  </WidgetContainer>
                </div>
              );
            })}
          </ReactGridLayout>
        )}
      </div>

      <AddWidgetMenu
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        onAddWidget={handleAddWidget}
      />

      <SaveLayoutModal
        isOpen={isSaveModalOpen}
        onClose={() => setIsSaveModalOpen(false)}
        onSave={handleSaveCustomLayout}
      />
    </div>
  );
}
