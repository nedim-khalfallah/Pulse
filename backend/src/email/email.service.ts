import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class EmailService {
    private readonly logger = new Logger(EmailService.name);
    private transporter: nodemailer.Transporter;
    private emailEnabled: boolean;

    constructor(private configService: ConfigService) {
        this.emailEnabled = this.configService.get<string>('SMTP_HOST') !== undefined;

        if (this.emailEnabled) {
            this.transporter = nodemailer.createTransport({
                host: this.configService.get<string>('SMTP_HOST'),
                port: this.configService.get<number>('SMTP_PORT', 587),
                secure: this.configService.get<number>('SMTP_PORT') === 465,
                auth: {
                    user: this.configService.get<string>('SMTP_USER'),
                    pass: this.configService.get<string>('SMTP_PASS'),
                },
            });
            this.logger.log('Email service initialized with SMTP configuration');
        } else {
            this.transporter = nodemailer.createTransport({
                service: 'gmail',
                auth: {
                    user: process.env.EMAIL_USER || 'mediterasec@gmail.com',
                    pass: process.env.EMAIL_PASSWORD || '',
                },
            });
            this.logger.warn('Using fallback Gmail configuration');
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // T3.2 — Onboarding email (updated for unified Pulse agent)
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Sends the Pulse onboarding email with a signed one-click download link.
     * Replaced the legacy "contact your admin" text with a direct download CTA.
     *
     * @param recipientEmail  Customer's email address
     * @param clientName      Organisation name (e.g. "Acme Ltd")
     * @param downloadUrl     Signed URL from DownloadService.generateSetupDownloadUrl()
     * @param expiresInDays   Link lifetime shown to the user (default 7 days)
     */
    async sendInstallerPackage(
        recipientEmail: string,
        clientName: string,
        downloadUrl: string,
        expiresInDays: number = 7,
    ): Promise<{ success: boolean; error?: string }> {
        try {
            const html = this.generatePulseOnboardingEmail(clientName, downloadUrl, expiresInDays);
            const from = this.configService.get<string>(
                'EMAIL_FROM',
                'Pulse by MediteraSec <noreply@mediterasec.com>',
            );

            await this.transporter.sendMail({
                from,
                to: recipientEmail,
                subject: `Your Pulse security agent is ready to install — ${clientName}`,
                html,
                headers: { 'X-Mailer': 'Pulse Security Platform', 'X-Priority': '3' },
            });

            this.logger.log(`Pulse onboarding email sent to ${recipientEmail}`);
            return { success: true };
        } catch (error) {
            this.logger.error('Onboarding email failed:', error);
            return { success: false, error: error.message || 'Failed to send email' };
        }
    }

    private generatePulseOnboardingEmail(
        clientName: string,
        downloadUrl: string,
        expiresInDays: number,
    ): string {
        const expiryText = expiresInDays === 1 ? '24 hours' : `${expiresInDays} days`;
        return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Your Pulse agent is ready</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F1F5F9;color:#1E293B;line-height:1.6}
    .wrap{max-width:600px;margin:32px auto}
    .hdr{background:linear-gradient(135deg,#0F0F23,#1a1a3e);border-radius:12px 12px 0 0;padding:36px 40px;text-align:center}
    .logo{font-size:36px;margin-bottom:8px}
    .logo-name{color:#fff;font-size:22px;font-weight:700}
    .logo-sub{color:#94A3B8;font-size:13px;margin-top:2px}
    .body{background:#fff;padding:40px;border:1px solid #E2E8F0}
    h2{font-size:20px;font-weight:700;color:#0F172A;margin-bottom:12px}
    p{color:#475569;font-size:14px;margin-bottom:16px}
    .dl-box{background:#F8FAFF;border:2px solid #6366F1;border-radius:12px;padding:28px 32px;text-align:center;margin:28px 0}
    .dl-box p{color:#64748B;font-size:13px;margin-bottom:20px}
    .btn{display:inline-block;background:linear-gradient(135deg,#6366F1,#818CF8);color:#fff!important;text-decoration:none;padding:14px 36px;border-radius:8px;font-weight:700;font-size:15px}
    .expiry{display:inline-block;margin-top:14px;font-size:12px;color:#94A3B8}
    .steps{margin:24px 0}
    .step{display:flex;align-items:flex-start;gap:14px;margin-bottom:14px}
    .sn{flex-shrink:0;width:28px;height:28px;background:#6366F1;color:#fff;border-radius:50%;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center}
    .st{font-size:14px;color:#334155;padding-top:4px}
    .note{background:#FFF7ED;border-left:4px solid #F59E0B;padding:12px 16px;border-radius:4px;font-size:13px;color:#92400E;margin-bottom:20px}
    .ftr{background:#F8FAFC;border-radius:0 0 12px 12px;border:1px solid #E2E8F0;border-top:none;padding:24px 40px;text-align:center}
    .ftr p{font-size:12px;color:#94A3B8;margin-bottom:4px}
    a{color:#6366F1;text-decoration:none}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div class="logo">⚡</div>
      <div class="logo-name">Pulse</div>
      <div class="logo-sub">by MediteraSec — Security Monitoring</div>
    </div>
    <div class="body">
      <h2>Welcome to Pulse, ${clientName}!</h2>
      <p>Your Pulse security agent is ready to install. Click the button below to download your personalised setup package — it takes about 2 minutes and requires no technical knowledge.</p>
      <div class="dl-box">
        <p>Your setup package includes everything needed — no manual configuration required.</p>
        <a href="${downloadUrl}" class="btn">⬇️ Download Pulse Setup</a><br/>
        <span class="expiry">⏱ This link expires in ${expiryText}</span>
      </div>
      <div class="steps">
        <div class="step"><div class="sn">1</div><div class="st"><strong>Download</strong> PulseSetup.zip using the button above</div></div>
        <div class="step"><div class="sn">2</div><div class="st"><strong>Extract</strong> the ZIP to any folder</div></div>
        <div class="step"><div class="sn">3</div><div class="st"><strong>Right-click PulseWizard.exe</strong> and select <em>Run as administrator</em></div></div>
        <div class="step"><div class="sn">4</div><div class="st"><strong>Follow the wizard</strong> — it activates and installs Pulse automatically</div></div>
      </div>
      <div class="note">⚠️ Administrator privileges are required. Right-click → <strong>Run as administrator</strong>.</div>
      <p>Once installed, your devices will appear in your <a href="https://pulse.mediterasec.com">Pulse dashboard</a> within a few minutes. Need help? <a href="mailto:support@mediterasec.com">support@mediterasec.com</a></p>
    </div>
    <div class="ftr">
      <p><strong>Pulse by MediteraSec</strong></p>
      <p>Advanced Security Monitoring for SMEs</p>
      <p style="margin-top:10px;opacity:.7">This is an automated message — please do not reply.<br/><a href="https://mediterasec.com/privacy">Privacy Policy</a></p>
    </div>
  </div>
</body>
</html>`;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Existing methods — unchanged
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Send critical alert email
     */
    async sendAlertEmail(alert: any, recipientEmail: string): Promise<void> {
        const severityColor = {
            critical: '#dc2626',
            high: '#ea580c',
            medium: '#ca8a04',
            low: '#0891b2',
        }[alert.severity] || '#64748b';

        const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: ${severityColor}; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
                .content { background: #f9fafb; padding: 20px; border: 1px solid #e5e7eb; }
                .detail { margin: 10px 0; }
                .label { font-weight: bold; color: #4b5563; }
                .button { display: inline-block; padding: 12px 24px; background: ${severityColor}; color: white; text-decoration: none; border-radius: 4px; margin: 10px 0; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header"><h1>🚨 Security Alert</h1></div>
                <div class="content">
                    <h2>${alert.title}</h2>
                    <p>${alert.description || alert.message || 'Security event detected'}</p>
                    <div class="detail"><span class="label">Severity:</span> <span style="color: ${severityColor}; font-weight: bold; text-transform: uppercase;">${alert.severity}</span></div>
                    <div class="detail"><span class="label">Time:</span> ${new Date(alert.timestamp || alert.createdAt).toLocaleString()}</div>
                    ${alert.sourceSensor ? `<div class="detail"><span class="label">Sensor:</span> ${alert.sourceSensor}</div>` : ''}
                    <a href="${this.configService.get('FRONTEND_URL', 'http://localhost:3000')}/alerts/${alert.id}" class="button">View Alert</a>
                </div>
            </div>
        </body>
        </html>
        `;

        const subject = `🚨 ${alert.severity.toUpperCase()} Alert: ${alert.title}`;
        const from = this.configService.get<string>('EMAIL_FROM', 'VetraGuard <noreply@vetraguard.com>');
        await this.transporter.sendMail({ from, to: recipientEmail, subject, html });
        this.logger.log(`Alert email sent to ${recipientEmail}`);
    }

    /**
     * Send password reset email
     */
    async sendPasswordResetEmail(email: string, resetToken: string, userName: string): Promise<void> {
        const resetUrl = this.configService.get<string>('FRONTEND_URL', 'http://localhost:3000') +
            `/reset-password?token=${resetToken}`;

        const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: #1f2937; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
                .content { background: #f9fafb; padding: 20px; border: 1px solid #e5e7eb; }
                .button { display: inline-block; padding: 12px 24px; background: #2563eb; color: white; text-decoration: none; border-radius: 4px; margin: 20px 0; }
                .warning { background: #fef3c7; border-left: 4px solid #f59e0b; padding: 12px; margin: 20px 0; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header"><h1>🔐 Password Reset</h1></div>
                <div class="content">
                    <p>Hello ${userName},</p>
                    <p>Click the button below to reset your VetraGuard password:</p>
                    <a href="${resetUrl}" class="button">Reset Password</a>
                    <div class="warning"><strong>⚠️</strong> This link expires in 1 hour. If you didn't request this, ignore this email.</div>
                </div>
            </div>
        </body>
        </html>
        `;

        const subject = 'Password Reset Request - VetraGuard';
        const from = this.configService.get<string>('EMAIL_FROM', 'VetraGuard <noreply@vetraguard.com>');
        await this.transporter.sendMail({ from, to: email, subject, html });
        this.logger.log(`Password reset email sent to ${email}`);
    }

    /**
     * Send weekly protection digest email
     */
    async sendWeeklyDigestEmail(recipientEmail: string, clientName: string, html: string): Promise<void> {
        const subject = `🛡️ Pulse Weekly Protection Digest for ${clientName}`;
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        await this.transporter.sendMail({
            from,
            to: recipientEmail,
            subject,
            html,
            headers: { 'X-Mailer': 'Pulse Security Platform', 'X-Priority': '3' },
        });
        this.logger.log(`Weekly digest email sent to ${recipientEmail}`);
    }

    async sendSubscriptionSuspended(email: string, clientName: string, reason: string): Promise<void> {
        const reasonText = reason === 'payment_failed' ? 'due to outstanding payment' : 'by request';
        const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: #dc2626; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
                .content { background: #f9fafb; padding: 20px; border: 1px solid #e5e7eb; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header"><h1>🔒 Subscription Suspended</h1></div>
                <div class="content">
                    <p>Hello ${clientName},</p>
                    <p>Your VetraGuard Pulse subscription has been suspended ${reasonText}. All endpoint protection features have been deactivated.</p>
                    <p>Please log in to your account or contact support to resolve this issue and reactivate protection.</p>
                </div>
            </div>
        </body>
        </html>
        `;
        const subject = `🔒 Pulse Subscription Suspended — ${clientName}`;
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        await this.transporter.sendMail({ from, to: email, subject, html });
        this.logger.log(`Subscription suspension email sent to ${email}`);
    }

    async sendSubscriptionReactivated(email: string, clientName: string): Promise<void> {
        const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: #16a34a; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
                .content { background: #f9fafb; padding: 20px; border: 1px solid #e5e7eb; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header"><h1>✅ Subscription Reactivated</h1></div>
                <div class="content">
                    <p>Hello ${clientName},</p>
                    <p>Your VetraGuard Pulse subscription has been successfully reactivated. Protection has been restored on all your endpoint devices.</p>
                </div>
            </div>
        </body>
        </html>
        `;
        const subject = `✅ Pulse Subscription Reactivated — ${clientName}`;
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        await this.transporter.sendMail({ from, to: email, subject, html });
        this.logger.log(`Subscription reactivation email sent to ${email}`);
    }

    async sendExpiryReminder(email: string, clientName: string, daysLeft: number): Promise<void> {
        let subject = `⚠️ Pulse Subscription Expiring in ${daysLeft} Days — ${clientName}`;
        let headerColor = '#ca8a04';
        let headerText = '⚠️ Subscription Expiring Soon';
        let bodyText = `<p>This is a reminder that your VetraGuard Pulse subscription will expire in <strong>${daysLeft} days</strong>.</p>
                       <p>Please renew your subscription to avoid any interruption in endpoint security monitoring.</p>`;

        if (daysLeft === 0) {
            subject = `⚠️ Action Required: VetraGuard Pulse Payment Failed — ${clientName}`;
            headerColor = '#dc2626';
            headerText = '❌ Subscription Payment Failed';
            bodyText = `<p>Your subscription payment failed. We have entered a <strong>7-day grace period</strong> for your workspace.</p>
                       <p>Please update your payment method to ensure continuous host security coverage. If unpaid, security agents will be deactivated at the end of the grace period.</p>`;
        } else if (daysLeft === -3) {
            subject = `⚠️ Urgent: VetraGuard Pulse Dashboard Locked (Read-Only) — ${clientName}`;
            headerColor = '#ea580c';
            headerText = '🔒 Dashboard Placed in Read-Only State';
            bodyText = `<p>Your subscription payment remains unresolved. Your administration dashboard has been placed in a <strong>read-only state</strong>.</p>
                       <p>You have <strong>4 days remaining</strong> before all host protection collectors are fully suspended.</p>`;
        }

        const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: ${headerColor}; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
                .content { background: #f9fafb; padding: 20px; border: 1px solid #e5e7eb; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header"><h1>${headerText}</h1></div>
                <div class="content">
                    <p>Hello ${clientName},</p>
                    ${bodyText}
                </div>
            </div>
        </body>
        </html>
        `;
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        await this.transporter.sendMail({ from, to: email, subject, html });
        this.logger.log(`Subscription expiry reminder email sent to ${email} (daysLeft: ${daysLeft})`);
    }
    
    // ─────────────────────────────────────────────────────────────────────────
    // GAP-19 — Additional Onboarding & Dunning Email Templates
    // ─────────────────────────────────────────────────────────────────────────

    async sendCompleteSetupReminder(
        email: string,
        clientName: string,
        downloadUrl: string,
    ): Promise<void> {
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        const subject = `Action Required: Complete your Pulse setup — ${clientName}`;
        const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Complete your Pulse setup</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F1F5F9;color:#1E293B;line-height:1.6}
    .wrap{max-width:600px;margin:32px auto}
    .hdr{background:linear-gradient(135deg,#0F0F23,#1a1a3e);border-radius:12px 12px 0 0;padding:36px 40px;text-align:center}
    .logo{font-size:36px;margin-bottom:8px}
    .logo-name{color:#fff;font-size:22px;font-weight:700}
    .logo-sub{color:#94A3B8;font-size:13px;margin-top:2px}
    .body{background:#fff;padding:40px;border:1px solid #E2E8F0}
    h2{font-size:20px;font-weight:700;color:#0F172A;margin-bottom:12px}
    p{color:#475569;font-size:14px;margin-bottom:16px}
    .dl-box{background:#F8FAFF;border:2px solid #ca8a04;border-radius:12px;padding:28px 32px;text-align:center;margin:28px 0}
    .dl-box p{color:#64748B;font-size:13px;margin-bottom:20px}
    .btn{display:inline-block;background:linear-gradient(135deg,#ca8a04,#eab308);color:#fff!important;text-decoration:none;padding:14px 36px;border-radius:8px;font-weight:700;font-size:15px}
    .expiry{display:inline-block;margin-top:14px;font-size:12px;color:#dc2626;font-weight:bold}
    .ftr{background:#F8FAFC;border-radius:0 0 12px 12px;border:1px solid #E2E8F0;border-top:none;padding:24px 40px;text-align:center}
    .ftr p{font-size:12px;color:#94A3B8;margin-bottom:4px}
    a{color:#6366F1;text-decoration:none}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div class="logo">⚡</div>
      <div class="logo-name">Pulse</div>
      <div class="logo-sub">by MediteraSec — Security Monitoring</div>
    </div>
    <div class="body">
      <h2>Complete Your Setup, ${clientName}!</h2>
      <p>Your Pulse setup package is generated, but you haven't installed the agent on your devices yet. Endpoint security is not active until the setup wizard has run.</p>
      <div class="dl-box">
        <p>Click below to download and run the setup wizard. It takes under 2 minutes.</p>
        <a href="${downloadUrl}" class="btn">⬇️ Download Pulse Setup</a><br/>
        <span class="expiry">⚠️ Your setup token expires in 24 hours</span>
      </div>
      <p>Need help? You can contact our support team at <a href="mailto:support@mediterasec.com">support@mediterasec.com</a>.</p>
    </div>
    <div class="ftr">
      <p><strong>Pulse by MediteraSec</strong></p>
      <p>Advanced Security Monitoring for SMEs</p>
    </div>
  </div>
</body>
</html>`;
        await this.transporter.sendMail({ from, to: email, subject, html });
        this.logger.log(`Setup completion reminder email sent to ${email}`);
    }

    async sendFirstDeviceProtected(
        email: string,
        clientName: string,
        hostname: string,
    ): Promise<void> {
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        const subject = `⚡ Pulse is protecting your first device: ${hostname} — ${clientName}`;
        const dashboardUrl = this.configService.get<string>('FRONTEND_URL', 'https://pulse.mediterasec.com');
        const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>First device protected</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F1F5F9;color:#1E293B;line-height:1.6}
    .wrap{max-width:600px;margin:32px auto}
    .hdr{background:linear-gradient(135deg,#0F0F23,#1a1a3e);border-radius:12px 12px 0 0;padding:36px 40px;text-align:center}
    .logo{font-size:36px;margin-bottom:8px}
    .logo-name{color:#fff;font-size:22px;font-weight:700}
    .logo-sub{color:#94A3B8;font-size:13px;margin-top:2px}
    .body{background:#fff;padding:40px;border:1px solid #E2E8F0}
    h2{font-size:20px;font-weight:700;color:#16a34a;margin-bottom:12px}
    p{color:#475569;font-size:14px;margin-bottom:16px}
    .status-box{background:#F0FDF4;border:2px solid #16a34a;border-radius:12px;padding:28px 32px;text-align:center;margin:28px 0}
    .status-box p{color:#166534;font-size:14px;font-weight:bold;margin-bottom:20px}
    .btn{display:inline-block;background:linear-gradient(135deg,#16a34a,#22c55e);color:#fff!important;text-decoration:none;padding:14px 36px;border-radius:8px;font-weight:700;font-size:15px}
    .ftr{background:#F8FAFC;border-radius:0 0 12px 12px;border:1px solid #E2E8F0;border-top:none;padding:24px 40px;text-align:center}
    .ftr p{font-size:12px;color:#94A3B8;margin-bottom:4px}
    a{color:#6366F1;text-decoration:none}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div class="logo">🛡️</div>
      <div class="logo-name">Pulse</div>
      <div class="logo-sub">by MediteraSec — Security Monitoring</div>
    </div>
    <div class="body">
      <h2>Your first device is protected!</h2>
      <p>Excellent news, ${clientName}! Your first endpoint device <strong>${hostname}</strong> has successfully connected to VetraGuard Pulse and is now actively protected.</p>
      <div class="status-box">
        <p>VetraGuard Pulse is actively monitoring process, network, and file activity on ${hostname}.</p>
        <a href="${dashboardUrl}" class="btn">↗️ Open Security Dashboard</a>
      </div>
      <p>To secure additional machines, log in to your dashboard to download the installer for your other endpoints.</p>
    </div>
    <div class="ftr">
      <p><strong>Pulse by MediteraSec</strong></p>
      <p>Advanced Security Monitoring for SMEs</p>
    </div>
  </div>
</body>
</html>`;
        await this.transporter.sendMail({ from, to: email, subject, html });
        this.logger.log(`First device protected email sent to ${email} for ${hostname}`);
    }

    async sendFullyProtected(
        email: string,
        clientName: string,
    ): Promise<void> {
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        const subject = `🛡️ All plan seats filled: You are fully protected! — ${clientName}`;
        const dashboardUrl = this.configService.get<string>('FRONTEND_URL', 'https://pulse.mediterasec.com');
        const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Fully protected</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F1F5F9;color:#1E293B;line-height:1.6}
    .wrap{max-width:600px;margin:32px auto}
    .hdr{background:linear-gradient(135deg,#0F0F23,#1a1a3e);border-radius:12px 12px 0 0;padding:36px 40px;text-align:center}
    .logo{font-size:36px;margin-bottom:8px}
    .logo-name{color:#fff;font-size:22px;font-weight:700}
    .logo-sub{color:#94A3B8;font-size:13px;margin-top:2px}
    .body{background:#fff;padding:40px;border:1px solid #E2E8F0}
    h2{font-size:20px;font-weight:700;color:#1e1b4b;margin-bottom:12px}
    p{color:#475569;font-size:14px;margin-bottom:16px}
    .box{background:#EEF2F6;border-radius:12px;padding:28px 32px;text-align:center;margin:28px 0}
    .btn{display:inline-block;background:linear-gradient(135deg,#6366F1,#818CF8);color:#fff!important;text-decoration:none;padding:14px 36px;border-radius:8px;font-weight:700;font-size:15px}
    .ftr{background:#F8FAFC;border-radius:0 0 12px 12px;border:1px solid #E2E8F0;border-top:none;padding:24px 40px;text-align:center}
    .ftr p{font-size:12px;color:#94A3B8;margin-bottom:4px}
    a{color:#6366F1;text-decoration:none}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div class="logo">🛡️</div>
      <div class="logo-name">Pulse</div>
      <div class="logo-sub">by MediteraSec — Security Monitoring</div>
    </div>
    <div class="body">
      <h2>You are fully protected!</h2>
      <p>Hello ${clientName},</p>
      <p>All subscription seats for your organization have been filled. All devices are now monitored and protected under your plan.</p>
      <div class="box">
        <p style="margin-bottom:20px;font-weight:bold;color:#1E293B">Your fleet is fully secure. Monitor alerts and device compliance in real-time.</p>
        <a href="${dashboardUrl}" class="btn">↗️ Open Security Dashboard</a>
      </div>
      <p>If you need to protect additional devices, you can upgrade your subscription plan at any time through the settings panel in your dashboard.</p>
    </div>
    <div class="ftr">
      <p><strong>Pulse by MediteraSec</strong></p>
      <p>Advanced Security Monitoring for SMEs</p>
    </div>
  </div>
</body>
</html>`;
        await this.transporter.sendMail({ from, to: email, subject, html });
        this.logger.log(`Fully protected notice email sent to ${email}`);
    }

    async sendNeedHelpSettingUp(
        email: string,
        clientName: string,
        downloadUrl: string,
    ): Promise<void> {
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        const subject = `Need help setting up VetraGuard Pulse? — ${clientName}`;
        const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Need help setting up?</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F1F5F9;color:#1E293B;line-height:1.6}
    .wrap{max-width:600px;margin:32px auto}
    .hdr{background:linear-gradient(135deg,#0F0F23,#1a1a3e);border-radius:12px 12px 0 0;padding:36px 40px;text-align:center}
    .logo{font-size:36px;margin-bottom:8px}
    .logo-name{color:#fff;font-size:22px;font-weight:700}
    .logo-sub{color:#94A3B8;font-size:13px;margin-top:2px}
    .body{background:#fff;padding:40px;border:1px solid #E2E8F0}
    h2{font-size:20px;font-weight:700;color:#0F172A;margin-bottom:12px}
    p{color:#475569;font-size:14px;margin-bottom:16px}
    .dl-box{background:#F8FAFF;border:2px solid #6366F1;border-radius:12px;padding:28px 32px;text-align:center;margin:28px 0}
    .dl-box p{color:#64748B;font-size:13px;margin-bottom:20px}
    .btn{display:inline-block;background:linear-gradient(135deg,#6366F1,#818CF8);color:#fff!important;text-decoration:none;padding:14px 36px;border-radius:8px;font-weight:700;font-size:15px}
    .ftr{background:#F8FAFC;border-radius:0 0 12px 12px;border:1px solid #E2E8F0;border-top:none;padding:24px 40px;text-align:center}
    .ftr p{font-size:12px;color:#94A3B8;margin-bottom:4px}
    a{color:#6366F1;text-decoration:none}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div class="logo">⚡</div>
      <div class="logo-name">Pulse</div>
      <div class="logo-sub">by MediteraSec — Security Monitoring</div>
    </div>
    <div class="body">
      <h2>Need help setting up?</h2>
      <p>Hello ${clientName},</p>
      <p>We noticed it has been 48 hours since you created your VetraGuard Pulse account, but no security agents have been installed yet.</p>
      <p>Setting up is simple and takes less than 2 minutes. Right-click the installer and choose <strong>Run as administrator</strong> to configure the agent.</p>
      <div class="dl-box">
        <p>Download your personalized setup package directly:</p>
        <a href="${downloadUrl}" class="btn">⬇️ Download Pulse Setup</a>
      </div>
      <p>If you're having trouble, simply reply to this email to reach our support engineering team directly.</p>
    </div>
    <div class="ftr">
      <p><strong>Pulse by MediteraSec</strong></p>
      <p>Advanced Security Monitoring for SMEs</p>
    </div>
  </div>
</body>
</html>`;
        await this.transporter.sendMail({ from, to: email, subject, html });
        this.logger.log(`Setup help reminder email sent to ${email}`);
    }

    async sendUpcomingCharge(
        email: string,
        clientName: string,
        amount: string,
        date: string,
    ): Promise<void> {
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        const subject = `ℹ️ Subscription Renewal Notice — ${clientName}`;
        const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Renewal Notice</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F1F5F9;color:#1E293B;line-height:1.6}
    .wrap{max-width:600px;margin:32px auto}
    .hdr{background:linear-gradient(135deg,#0F0F23,#1a1a3e);border-radius:12px 12px 0 0;padding:36px 40px;text-align:center}
    .logo{font-size:36px;margin-bottom:8px}
    .logo-name{color:#fff;font-size:22px;font-weight:700}
    .logo-sub{color:#94A3B8;font-size:13px;margin-top:2px}
    .body{background:#fff;padding:40px;border:1px solid #E2E8F0}
    h2{font-size:20px;font-weight:700;color:#0F172A;margin-bottom:12px}
    p{color:#475569;font-size:14px;margin-bottom:16px}
    .box{background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:20px;margin:20px 0}
    .ftr{background:#F8FAFC;border-radius:0 0 12px 12px;border:1px solid #E2E8F0;border-top:none;padding:24px 40px;text-align:center}
    .ftr p{font-size:12px;color:#94A3B8;margin-bottom:4px}
    a{color:#6366F1;text-decoration:none}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div class="logo">⚡</div>
      <div class="logo-name">Pulse</div>
      <div class="logo-sub">by MediteraSec — Security Monitoring</div>
    </div>
    <div class="body">
      <h2>Subscription Renewal Notice</h2>
      <p>Hello ${clientName},</p>
      <p>This is a friendly reminder that your VetraGuard Pulse subscription will automatically renew on <strong>${date}</strong>.</p>
      <div class="box">
        <p><strong>Upcoming Charge Details:</strong></p>
        <p>Renewal Date: ${date}</p>
        <p>Estimated Amount: ${amount}</p>
      </div>
      <p>The charge will be processed using your default payment method on file. You don't need to take any action if your payment details are up-to-date.</p>
    </div>
    <div class="ftr">
      <p><strong>Pulse by MediteraSec</strong></p>
      <p>Advanced Security Monitoring for SMEs</p>
    </div>
  </div>
</body>
</html>`;
        await this.transporter.sendMail({ from, to: email, subject, html });
        this.logger.log(`Upcoming charge renewal notice email sent to ${email}`);
    }

    async sendTrialWillEnd(
        email: string,
        clientName: string,
        daysLeft: number,
    ): Promise<void> {
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        const subject = `⚠️ Pulse Trial Ending in ${daysLeft} Days — ${clientName}`;
        const dashboardUrl = this.configService.get<string>('FRONTEND_URL', 'https://pulse.mediterasec.com');
        const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Trial Ending</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F1F5F9;color:#1E293B;line-height:1.6}
    .wrap{max-width:600px;margin:32px auto}
    .hdr{background:linear-gradient(135deg,#0F0F23,#1a1a3e);border-radius:12px 12px 0 0;padding:36px 40px;text-align:center}
    .logo{font-size:36px;margin-bottom:8px}
    .logo-name{color:#fff;font-size:22px;font-weight:700}
    .logo-sub{color:#94A3B8;font-size:13px;margin-top:2px}
    .body{background:#fff;padding:40px;border:1px solid #E2E8F0}
    h2{font-size:20px;font-weight:700;color:#ca8a04;margin-bottom:12px}
    p{color:#475569;font-size:14px;margin-bottom:16px}
    .box{background:#FEFCE8;border:2px solid #eab308;border-radius:12px;padding:28px 32px;text-align:center;margin:28px 0}
    .btn{display:inline-block;background:linear-gradient(135deg,#ca8a04,#eab308);color:#fff!important;text-decoration:none;padding:14px 36px;border-radius:8px;font-weight:700;font-size:15px}
    .ftr{background:#F8FAFC;border-radius:0 0 12px 12px;border:1px solid #E2E8F0;border-top:none;padding:24px 40px;text-align:center}
    .ftr p{font-size:12px;color:#94A3B8;margin-bottom:4px}
    a{color:#6366F1;text-decoration:none}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div class="logo">⚠️</div>
      <div class="logo-name">Pulse</div>
      <div class="logo-sub">by MediteraSec — Security Monitoring</div>
    </div>
    <div class="body">
      <h2>Your Free Trial is Ending</h2>
      <p>Hello ${clientName},</p>
      <p>Your VetraGuard Pulse free trial will expire in <strong>${daysLeft} days</strong>.</p>
      <div class="box">
        <p style="margin-bottom:20px;font-weight:bold;color:#854d0e">Add a payment method to ensure continuous host monitoring and protection.</p>
        <a href="${dashboardUrl}" class="btn">↗️ Add Payment Method</a>
      </div>
      <p>If you have any questions during onboarding, reach out to our team at <a href="mailto:support@mediterasec.com">support@mediterasec.com</a>.</p>
    </div>
    <div class="ftr">
      <p><strong>Pulse by MediteraSec</strong></p>
      <p>Advanced Security Monitoring for SMEs</p>
    </div>
  </div>
</body>
</html>`;
        await this.transporter.sendMail({ from, to: email, subject, html });
        this.logger.log(`Trial expiration notice email sent to ${email}`);
    }

    async sendCancellationConfirmation(
        email: string,
        clientName: string,
    ): Promise<void> {
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        const subject = `❌ Pulse Subscription Cancelled — ${clientName}`;
        const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Subscription Cancelled</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F1F5F9;color:#1E293B;line-height:1.6}
    .wrap{max-width:600px;margin:32px auto}
    .hdr{background:linear-gradient(135deg,#0F0F23,#1a1a3e);border-radius:12px 12px 0 0;padding:36px 40px;text-align:center}
    .logo{font-size:36px;margin-bottom:8px}
    .logo-name{color:#fff;font-size:22px;font-weight:700}
    .logo-sub{color:#94A3B8;font-size:13px;margin-top:2px}
    .body{background:#fff;padding:40px;border:1px solid #E2E8F0}
    h2{font-size:20px;font-weight:700;color:#0F172A;margin-bottom:12px}
    p{color:#475569;font-size:14px;margin-bottom:16px}
    .box{background:#FFF5F5;border:1px solid #FEB2B2;border-radius:8px;padding:20px;margin:20px 0}
    .ftr{background:#F8FAFC;border-radius:0 0 12px 12px;border:1px solid #E2E8F0;border-top:none;padding:24px 40px;text-align:center}
    .ftr p{font-size:12px;color:#94A3B8;margin-bottom:4px}
    a{color:#6366F1;text-decoration:none}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div class="logo">⚡</div>
      <div class="logo-name">Pulse</div>
      <div class="logo-sub">by MediteraSec — Cancelled</div>
    </div>
    <div class="body">
      <h2>Subscription Cancelled</h2>
      <p>Hello ${clientName},</p>
      <p>This email confirms that your VetraGuard Pulse subscription has been cancelled.</p>
      <div class="box">
        <p style="color:#C53030;font-weight:bold">Your workspace has been deactivated, and all endpoint protection collectors are now suspended.</p>
      </div>
      <p>We will retain your threat intelligence logs and posture records for 30 days. If you decide to return, you can reactivate your account at any time within this period.</p>
      <p>Thank you for choosing VetraGuard. If you have feedback on how we can improve, please write to us.</p>
    </div>
    <div class="ftr">
      <p><strong>Pulse by MediteraSec</strong></p>
      <p>Advanced Security Monitoring for SMEs</p>
    </div>
  </div>
</body>
</html>`;
        await this.transporter.sendMail({ from, to: email, subject, html });
        this.logger.log(`Subscription cancellation email sent to ${email}`);
    }

    async sendUpgradeRequestEmail(
        clientName: string,
        clientEmail: string,
        requestedPlan: string,
        notes?: string,
    ): Promise<void> {
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        const to = 'sales@mediterasec.com';
        const subject = `⚡ New Plan Upgrade Request: ${clientName}`;
        const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: #6366f1; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
                .content { background: #f9fafb; padding: 20px; border: 1px solid #e5e7eb; }
                .label { font-weight: bold; color: #4b5563; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header"><h1>⚡ Upgrade Request</h1></div>
                <div class="content">
                    <p>A customer has requested a subscription plan upgrade:</p>
                    <p><span class="label">Organization Name:</span> ${clientName}</p>
                    <p><span class="label">Contact Email:</span> ${clientEmail}</p>
                    <p><span class="label">Requested Plan:</span> ${requestedPlan}</p>
                    \${notes ? \`<p><span class="label">Notes/Requests:</span> \${notes}</p>\` : ''}
                </div>
            </div>
        </body>
        </html>
        `;
        await this.transporter.sendMail({ from, to, subject, html });
        this.logger.log(`Upgrade request email sent for ${clientName}`);
    }

    async sendCancellationRequestEmail(
        clientName: string,
        clientEmail: string,
        reason?: string,
    ): Promise<void> {
        const from = this.configService.get<string>('EMAIL_FROM', 'Pulse by MediteraSec <noreply@mediterasec.com>');
        const to = 'support@mediterasec.com';
        const subject = `⚠️ Subscription Cancellation Request: ${clientName}`;
        const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: #dc2626; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
                .content { background: #f9fafb; padding: 20px; border: 1px solid #e5e7eb; }
                .label { font-weight: bold; color: #4b5563; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header"><h1>⚠️ Cancellation Request</h1></div>
                <div class="content">
                    <p>A customer has requested to cancel their subscription:</p>
                    <p><span class="label">Organization Name:</span> ${clientName}</p>
                    <p><span class="label">Contact Email:</span> ${clientEmail}</p>
                    \${reason ? \`<p><span class="label">Reason:</span> \${reason}</p>\` : ''}
                </div>
            </div>
        </body>
        </html>
        `;
        await this.transporter.sendMail({ from, to, subject, html });
        this.logger.log(`Cancellation request email sent for ${clientName}`);
    }
}

