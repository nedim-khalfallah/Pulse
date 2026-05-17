// @ts-nocheck
import { useTranslation } from './provider';
import { WidgetType } from '@/lib/dashboard-config';

// Helper mapping from widget types to translation keys
const widgetTranslationKeys: Record<WidgetType, string> = {
    'alerts-kpi': 'widgets.alertsKpi.name',
    'critical-kpi': 'widgets.criticalKpi.name',
    'sensors-kpi': 'widgets.sensorsKpi.name',
    'events-kpi': 'widgets.eventsKpi.name',
    'traffic-chart': 'widgets.trafficChart.name',
    'threat-distribution': 'widgets.threatDistribution.name',
    'priority-threats': 'widgets.priorityThreats.name',
    'network-health': 'widgets.networkHealth.name',
    'clock': 'widgets.clock.name',
    'system-health': 'widgets.systemHealth.name',
    'security-score': 'widgets.securityScore.name',
    'security-status': 'widgets.securityStatus.name',
    'active-threats': 'widgets.activeThreats.name',
    'alerts-timeline': 'widgets.alertsTimeline.name',
    'anomaly-score': 'widgets.anomalyScore.name',
    'top-talkers': 'widgets.topTalkers.name',
    'suspicious-processes': 'widgets.suspiciousProcesses.name',
    'ai-insight': 'widgets.aiInsight.name',
    'security-digest': 'widgets.securityDigest.name',
    'recommended-actions': 'widgets.recommendedActions.name',
    'ml-threat-classes': 'widgets.mlThreatClasses.name',
};

export function useWidgetTranslation() {
    const { t } = useTranslation();

    const getWidgetName = (type: WidgetType): string => {
        return t(widgetTranslationKeys[type]);
    };

    return { getWidgetName };
}
