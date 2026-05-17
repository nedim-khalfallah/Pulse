// Mock AI-generated security reports
export interface SecurityReport {
    id: string;
    title: string;
    period: string;
    severity: 'low' | 'medium' | 'high';
    generatedAt: Date;
    sections: {
        executiveSummary: string;
        detectedActivity: string;
        alertInterpretation: string;
        sensorObservations: string;
        riskAssessment: {
            level: 'low' | 'moderate' | 'high' | 'critical';
            summary: string;
        };
        recommendedActions: string[];
    };
    metadata: {
        alertCount: number;
        sensorCount: number;
        timeframe: string;
    };
}

export const mockReports: SecurityReport[] = [
    {
        id: 'report-001',
        title: 'Daily Threat Summary',
        period: 'Last 24 hours',
        severity: 'medium',
        generatedAt: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2 hours ago
        sections: {
            executiveSummary: 'Over the past 24 hours, the security monitoring system detected moderate-level activity across the network infrastructure. A total of 47 alerts were generated, with 3 requiring immediate attention. Network sensors observed increased reconnaissance activity from external IP addresses, suggesting potential vulnerability scanning. No critical breaches detected, but elevated monitoring is recommended.',
            detectedActivity: 'The detection engine identified several notable patterns: (1) Multiple failed authentication attempts from IP 203.0.113.45 targeting SSH services, (2) Unusual outbound traffic patterns from host WS-DEV-012 during off-hours, suggesting potential data exfiltration or compromised workstation, (3) DNS queries to known command-and-control domains blocked by network sensors, and (4) Suspicious PowerShell execution detected on hosts WS-ADM-003 and WS-DEV-018.',
            alertInterpretation: 'The failed SSH authentication attempts indicate automated brute-force scanning. While unsuccessful, this represents ongoing reconnaissance efforts against perimeter defenses. The unusual outbound traffic from WS-DEV-012 warrants investigation—timestamps align with periods when the assigned user was not logged in. The blocked C2 domain queries suggest potential malware presence, though egress filtering prevented successful communication. PowerShell activity matches patterns consistent with common scripting tasks, but execution context should be verified.',
            sensorObservations: 'Network sensors processed 847GB of traffic with 12 anomaly detections. Host sensors on 156 endpoints reported normal baseline activity, with exceptions on 3 workstations. File integrity monitoring flagged 2 unexpected system file modifications on critical servers. Process monitoring detected 8 instances of privileged elevation, all within expected operational parameters except for one occurrence requiring review.',
            riskAssessment: {
                level: 'moderate',
                summary: 'Current security posture is stable with moderate risk exposure. The combination of external scanning activity and internal anomalies suggests persistent threat actor interest. While defensive layers are performing effectively, the potential compromised workstation represents the primary concern requiring immediate investigation.'
            },
            recommendedActions: [
                'Investigate WS-DEV-012 for potential compromise; isolate if necessary pending forensic analysis',
                'Review and strengthen SSH access controls; consider implementing IP whitelisting for administrative access',
                'Conduct malware scan on hosts with suspicious DNS queries; verify endpoint protection is current',
                'Audit PowerShell execution logs for WS-ADM-003 and WS-DEV-018 to confirm legitimacy',
                'Brief security team on ongoing reconnaissance activity patterns for awareness'
            ]
        },
        metadata: {
            alertCount: 47,
            sensorCount: 156,
            timeframe: '24 hours'
        }
    },
    {
        id: 'report-002',
        title: 'Weekly Security Overview',
        period: 'Last 7 days',
        severity: 'low',
        generatedAt: new Date(Date.now() - 24 * 60 * 60 * 1000), // 1 day ago
        sections: {
            executiveSummary: 'The past week demonstrated strong overall security posture with minimal concerning activity. Detection systems processed normal operational traffic with low false-positive rates. Alert volume remained consistent with baseline expectations. Network perimeter defenses successfully blocked 234 automated scanning attempts. All critical systems maintained expected availability and integrity.',
            detectedActivity: 'Routine security events included: scheduled vulnerability scans completing successfully, standard patch deployment activities logged by host sensors, periodic backup verification triggers generating expected alerts, and regular authentication pattern monitoring showing normal user behavior across the organization.',
            alertInterpretation: 'The majority of alerts this week were informational rather than actionable. The blocked scanning attempts represent background internet noise rather than targeted attacks. System maintenance activities generated expected detection events that correctly identified authorized administrative actions. No alerts required escalation to incident response.',
            sensorObservations: 'Host sensors across the infrastructure reported stable baselines throughout the week. Network traffic analysis showed expected daily and weekly patterns with no significant deviations. Endpoint protection systems maintained current signature databases with no detection failures. Log aggregation systems processed 4.2TB of security event data with normal storage consumption.',
            riskAssessment: {
                level: 'low',
                summary: 'Security risk level remains low with all defensive systems operating within normal parameters. No indicators of compromise detected. Current security controls are effective against observed threats.'
            },
            recommendedActions: [
                'Continue current security monitoring practices',
                'Proceed with scheduled quarterly security awareness training',
                'Review and update incident response playbooks during upcoming maintenance window',
                'Validate backup restoration procedures as part of routine testing'
            ]
        },
        metadata: {
            alertCount: 89,
            sensorCount: 158,
            timeframe: '7 days'
        }
    },
    {
        id: 'report-003',
        title: 'Critical Incident Analysis',
        period: 'Last 2 hours',
        severity: 'high',
        generatedAt: new Date(Date.now() - 15 * 60 * 1000), // 15 minutes ago
        sections: {
            executiveSummary: 'URGENT: A sophisticated intrusion attempt was detected and contained within the past 2 hours. Multiple coordinated attack vectors targeted database servers DB-PROD-01 and DB-PROD-02. The attack leveraged a known SQL injection vulnerability in a legacy web application. Defensive systems successfully blocked data exfiltration attempts, but initial access was achieved. Immediate containment measures are in effect. Full incident response protocol activated.',
            detectedActivity: 'Timeline of detected events: (1) Initial reconnaissance via web application scanning at 09:23, (2) SQL injection payload delivery at 09:31, (3) Successful authentication bypass detected at 09:32, (4) Lateral movement attempts from compromised web server to database tier at 09:35, (5) Data query patterns consistent with exfiltration at 09:38, (6) Egress filtering blocked outbound data transfer at 09:39, (7) Automated containment triggered at 09:40.',
            alertInterpretation: 'The attack sequence indicates a skilled threat actor with knowledge of the application stack. The SQL injection exploit targeted a specific vulnerable endpoint that was scheduled for patching next week. The rapid progression from initial access to attempted exfiltration suggests automation or pre-planned attack execution. Blocking the data transfer prevented compromise of sensitive information. The attacker\'s egress attempt used encrypted tunneling to evade basic inspection.',
            sensorObservations: 'Network sensors captured full packet data for forensic analysis. Host sensors on affected systems logged privilege escalation attempts and suspicious process execution. Database audit logs show unauthorized query execution accessing customer tables. Web application firewall logs confirm the initial injection vector. All evidence preserved for incident investigation.',
            riskAssessment: {
                level: 'high',
                summary: 'While the immediate attack was contained, the successful initial compromise represents a high-risk incident. The vulnerability exploited remains present in other environments. Threat actor demonstrated capability and intent. Comprehensive remediation required to prevent recurrence.'
            },
            recommendedActions: [
                'IMMEDIATE: Isolate affected servers and preserve forensic evidence',
                'IMMEDIATE: Apply emergency patch to vulnerable web application across all instances',
                'IMMEDIATE: Force credential reset for all accounts with access to compromised systems',
                'Conduct full forensic investigation to determine data accessed and potential persistence mechanisms',
                'Review and strengthen web application security controls and input validation',
                'Implement enhanced monitoring on database tier for suspicious query patterns',
                'Brief executive leadership on incident status and remediation timeline',
                'Consider engaging external incident response consultants for validation'
            ]
        },
        metadata: {
            alertCount: 23,
            sensorCount: 8,
            timeframe: '2 hours'
        }
    }
];

export function getReportById(id: string): SecurityReport | undefined {
    return mockReports.find(report => report.id === id);
}

export function getLatestReports(limit: number = 10): SecurityReport[] {
    return [...mockReports]
        .sort((a, b) => b.generatedAt.getTime() - a.generatedAt.getTime())
        .slice(0, limit);
}
