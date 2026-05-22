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
}

