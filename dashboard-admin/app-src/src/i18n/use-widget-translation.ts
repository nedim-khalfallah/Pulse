// @ts-nocheck
import { useTranslation } from './provider';
import { WidgetType } from '@/lib/dashboard-config';

// Helper mapping from widget types to translation keys
const widgetTranslationKeys: Record<WidgetType, string> = {
    'alerts-kpi': 'widgets.alertskpi.name',
    'critical-kpi': 'widgets.criticalkpi.name',
    'sensors-kpi': 'widgets.sensorskpi.name',
    'events-kpi': 'widgets.eventskpi.name',
    'traffic-chart': 'widgets.trafficchart.name',
    'threat-distribution': 'widgets.threatdistribution.name',
    'priority-threats': 'widgets.prioritythreats.name',
    'network-health': 'widgets.networkhealth.name',
    'clock': 'widgets.clock.name',
    'system-health': 'widgets.systemhealth.name',
    'security-score': 'widgets.securityscore.name',
    'security-status': 'widgets.securitystatus.name',
    'active-threats': 'widgets.activethreats.name',
    'alerts-timeline': 'widgets.alertstimeline.name',
    'anomaly-score': 'widgets.anomalyscore.name',
    'top-talkers': 'widgets.toptalkers.name',
    'suspicious-processes': 'widgets.suspiciousprocesses.name',
    'ai-insight': 'widgets.aiinsight.name',
    'security-digest': 'widgets.securitydigest.name',
    'recommended-actions': 'widgets.recommendedactions.name',
    'ml-threat-classes': 'widgets.mlthreatclasses.name',
};

export function useWidgetTranslation() {
    const { t } = useTranslation();

    const getWidgetName = (type: WidgetType): string => {
        return t(widgetTranslationKeys[type]);
    };

    return { getWidgetName };
}
