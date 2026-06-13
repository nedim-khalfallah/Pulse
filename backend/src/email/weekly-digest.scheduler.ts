import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThanOrEqual } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Client } from '../clients/entities/client.entity';
import { Alert } from '../alerts/entities/alert.entity';
import { Sensor } from '../sensors/entities/sensor.entity';
import { EmailService } from './email.service';

@Injectable()
export class WeeklyDigestScheduler {
    private readonly logger = new Logger(WeeklyDigestScheduler.name);

    constructor(
        @InjectRepository(Client)
        private clientsRepository: Repository<Client>,
        @InjectRepository(Alert)
        private alertsRepository: Repository<Alert>,
        @InjectRepository(Sensor)
        private sensorsRepository: Repository<Sensor>,
        private emailService: EmailService,
        private configService: ConfigService,
    ) {}

    // Runs every Monday at 9:00 AM (0 9 * * 1)
    @Cron('0 9 * * 1')
    async handleWeeklyDigestCron() {
        this.logger.log('Starting Weekly Protection Digest email task...');
        await this.sendDigests();
    }

    async sendDigests() {
        const clients = await this.clientsRepository.find({
            where: { isActive: true },
            relations: ['users'],
        });

        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        for (const client of clients) {
            try {
                // Get all alerts for this client in the last 7 days
                const alerts = await this.alertsRepository.find({
                    where: {
                        clientId: client.id,
                        detectedAt: MoreThanOrEqual(sevenDaysAgo),
                    },
                });

                // Get all active sensors for this client
                const sensors = await this.sensorsRepository.find({
                    where: {
                        clientId: client.id,
                    },
                });

                // Compile stats
                const totalAlerts = alerts.length;
                const criticalAlerts = alerts.filter(a => a.severity === 'critical').length;
                const highAlerts = alerts.filter(a => a.severity === 'high').length;
                const mediumAlerts = alerts.filter(a => a.severity === 'medium').length;
                const lowAlerts = alerts.filter(a => a.severity === 'low').length;

                // Category break-downs
                let canaryBlocks = 0;
                let tamperBlocks = 0;
                let honeyBlocks = 0;
                let processBlocks = 0;
                let networkBlocks = 0;

                for (const alert of alerts) {
                    const ctx = alert.context || {};
                    const title = (alert.title || '').toLowerCase();
                    const desc = (alert.description || '').toLowerCase();
                    const eventType = ctx.eventType || '';

                    if (eventType === 'canary' || title.includes('canary') || desc.includes('canary')) {
                        canaryBlocks++;
                    } else if (eventType === 'tamper' || title.includes('tamper') || desc.includes('tamper')) {
                        tamperBlocks++;
                    } else if (title.includes('honey') || title.includes('decoy') || desc.includes('honey') || desc.includes('decoy')) {
                        honeyBlocks++;
                    } else if (title.includes('connection') || title.includes('network') || title.includes('c2') || title.includes('port')) {
                        networkBlocks++;
                    } else {
                        processBlocks++;
                    }
                }

                const totalSensors = sensors.length;
                const activeSensors = sensors.filter(s => s.status === 'active' || s.status === 'healthy').length;
                const offlineSensors = totalSensors - activeSensors;

                // Health score calculation
                let healthScore = 100;
                healthScore -= offlineSensors * 10;
                const unresolvedAlerts = alerts.filter(a => a.currentState !== 'resolved' && a.currentState !== 'suppressed').length;
                healthScore -= unresolvedAlerts * 5;
                if (healthScore < 50) healthScore = 50;

                // Compile recipients
                const recipients = new Set<string>();
                if (client.contactEmail) {
                    recipients.add(client.contactEmail);
                }
                if (client.users) {
                    for (const user of client.users) {
                        if (user.isActive && user.email) {
                            recipients.add(user.email);
                        }
                    }
                }

                if (recipients.size === 0) {
                    this.logger.warn(`No email recipients found for client ${client.name} (id: ${client.id})`);
                    continue;
                }

                // Send digest HTML to recipients
                const dashboardUrl = this.configService.get('FRONTEND_URL', 'https://pulse.mediterasec.com');
                const html = this.generateDigestHtml(client.name, {
                    totalAlerts,
                    criticalAlerts,
                    highAlerts,
                    mediumAlerts,
                    lowAlerts,
                    canaryBlocks,
                    tamperBlocks,
                    honeyBlocks,
                    processBlocks,
                    networkBlocks,
                    totalSensors,
                    activeSensors,
                    healthScore,
                    dashboardUrl,
                });

                for (const recipient of recipients) {
                    await this.emailService.sendWeeklyDigestEmail(recipient, client.name, html);
                }

                this.logger.log(`Weekly Protection Digest sent to client ${client.name} (${recipients.size} users)`);
            } catch (err) {
                this.logger.error(`Failed to send digest for client ${client.name} (id: ${client.id}):`, err);
            }
        }
    }

    private generateDigestHtml(clientName: string, stats: any): string {
        return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Pulse Weekly Protection Digest</title>
  <link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Lato:wght@400;700&family=Outfit:wght@400;600;700&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Lato', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #F7FAFA; color: #124170; line-height: 1.6; }
    .wrapper { max-width: 650px; margin: 40px auto; padding: 0 20px; }
    .container { background-color: #ffffff; border: 1px solid rgba(103, 192, 144, 0.25); border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(18, 65, 112, 0.05); }
    .header { background: linear-gradient(135deg, #0C2D45, #124170); padding: 40px; text-align: center; border-bottom: 3px solid #67C090; }
    .logo { font-size: 42px; margin-bottom: 12px; display: inline-block; }
    .header h1 { font-family: 'Outfit', 'DM Serif Display', sans-serif; font-size: 26px; font-weight: 700; color: #AAFFC7; letter-spacing: 0.01em; margin-bottom: 6px; }
    .header p { color: #E8F8F1; font-size: 14px; opacity: 0.9; }
    .content { padding: 40px; }
    .welcome-text { font-size: 16px; margin-bottom: 24px; color: #215B63; }
    
    /* Stats Grid */
    .stats-table { width: 100%; border-collapse: separate; border-spacing: 12px; margin: 24px 0; }
    .stat-card { background-color: #F7FAFA; border: 1px solid rgba(103, 192, 144, 0.25); border-radius: 8px; padding: 20px; text-align: center; width: 33.33%; }
    .stat-value { font-family: 'Outfit', 'DM Serif Display', sans-serif; font-size: 32px; font-weight: 700; color: #215B63; margin-bottom: 4px; }
    .stat-label { font-size: 11px; font-weight: 700; text-transform: uppercase; color: #124170; letter-spacing: 0.5px; opacity: 0.8; }
    
    /* Section style */
    .section-title { font-family: 'Outfit', sans-serif; font-size: 18px; font-weight: 600; color: #215B63; border-bottom: 2px solid rgba(103, 192, 144, 0.2); padding-bottom: 8px; margin-top: 32px; margin-bottom: 16px; }
    
    /* Details List */
    .details-list { margin: 16px 0; list-style-type: none; }
    .details-item { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; margin-bottom: 8px; background-color: #F7FAFA; border-left: 4px solid #67C090; border-radius: 0 6px 6px 0; }
    .details-item.neutral { border-left-color: #215B63; }
    .details-item.accent { border-left-color: #AAFFC7; background-color: rgba(170, 255, 199, 0.1); }
    .item-label { font-size: 14px; font-weight: 600; color: #124170; }
    .item-count { font-family: 'Outfit', sans-serif; font-size: 16px; font-weight: 700; color: #215B63; }
    
    /* Recommendation banner */
    .recommendation-box { background-color: rgba(103, 192, 144, 0.08); border: 1px solid rgba(103, 192, 144, 0.3); border-radius: 8px; padding: 20px; margin: 28px 0; }
    .recommendation-box p { font-size: 14px; color: #215B63; }
    
    .cta-container { text-align: center; margin-top: 36px; }
    .cta-button { display: inline-block; background-color: #67C090; color: #124170 !important; text-decoration: none; padding: 14px 28px; border-radius: 30px; font-family: 'Outfit', sans-serif; font-weight: 700; font-size: 15px; box-shadow: 0 4px 12px rgba(103, 192, 144, 0.2); transition: transform 0.2s; }
    
    .footer { background-color: #F7FAFA; border-top: 1px solid rgba(103, 192, 144, 0.15); padding: 24px 40px; text-align: center; }
    .footer p { font-size: 12px; color: rgba(18, 65, 112, 0.6); margin-bottom: 6px; }
    .footer a { color: #67C090; text-decoration: none; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="container">
      <div class="header">
        <div class="logo">⚡</div>
        <h1>Pulse Weekly Protection Digest</h1>
        <p>Active Shield Monitoring & Value Report</p>
      </div>
      <div class="content">
        <p class="welcome-text">Hello <strong>${clientName}</strong> team,</p>
        <p>Here is your weekly summary of Pulse protection activities. Our sensors and classifiers continue to monitor and secure your organization’s devices 24/7.</p>
        
        <!-- Summary Stats Grid -->
        <table class="stats-table">
          <tr>
            <td class="stat-card">
              <div class="stat-value" style="color: #67C090;">${stats.healthScore}</div>
              <div class="stat-label">Health Score</div>
            </td>
            <td class="stat-card">
              <div class="stat-value">${stats.totalAlerts}</div>
              <div class="stat-label">Threats Blocked</div>
            </td>
            <td class="stat-card">
              <div class="stat-value">${stats.activeSensors} / ${stats.totalSensors}</div>
              <div class="stat-label">Sensors Online</div>
            </td>
          </tr>
        </table>
        
        <h2 class="section-title">Shield Activity Breakdown (Last 7 Days)</h2>
        <p style="font-size: 14px; margin-bottom: 16px;">VetraGuard intercepted and handled the following events in the background:</p>
        
        <div class="details-list">
          <div class="details-item accent">
            <span class="item-label">🔒 Ransomware Canary Protections Triggered</span>
            <span class="item-count">${stats.canaryBlocks}</span>
          </div>
          <div class="details-item accent">
            <span class="item-label">🛡️ Agent Self-Protection / Tamper Events Blocked</span>
            <span class="item-count">${stats.tamperBlocks}</span>
          </div>
          <div class="details-item">
            <span class="item-label">🍯 Decoy Honey Token Access Alerts</span>
            <span class="item-count">${stats.honeyBlocks}</span>
          </div>
          <div class="details-item neutral">
            <span class="item-label">💻 Suspicious Process Executions Terminated</span>
            <span class="item-count">${stats.processBlocks}</span>
          </div>
          <div class="details-item neutral">
            <span class="item-label">🌐 Malicious C2 / Network Connections Blocked</span>
            <span class="item-count">${stats.networkBlocks}</span>
          </div>
        </div>
        
        <h2 class="section-title">Hygiene & Recommendations</h2>
        <div class="recommendation-box">
          <p>
            ${stats.totalSensors - stats.activeSensors > 0 
              ? `⚠️ <strong>Action Needed:</strong> You currently have ${stats.totalSensors - stats.activeSensors} offline sensors. To restore your health score to 100%, please ensure all workstations have the VetraGuard Pulse agent active and connected.`
              : `✅ <strong>All Systems Secure:</strong> All configured sensors are online and reporting health telemetry. Your environment is fully protected against anti-tampering, ransomware propagation, and network threats.`
            }
          </p>
        </div>
        
        <div class="cta-container">
          <a href="${stats.dashboardUrl}" class="cta-button" target="_blank">Access Pulse Dashboard</a>
        </div>
      </div>
      
      <div class="footer">
        <p><strong>VetraGuard Pulse Security Platform</strong></p>
        <p>Advanced real-time threat detection and deception for SMEs</p>
        <p style="margin-top: 12px; font-size: 11px; opacity: 0.7;">This is an automated digest. Do not reply directly to this email.<br/><a href="https://mediterasec.com/privacy">Privacy Policy</a> | <a href="${stats.dashboardUrl}/settings">Notification Settings</a></p>
      </div>
    </div>
  </div>
</body>
</html>`;
    }
}
