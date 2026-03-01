import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import * as fs from 'fs';
import * as path from 'path';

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
            // Fallback to Gmail if SMTP not configured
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

    async sendInstallerPackage(
        recipientEmail: string,
        clientName: string,
        clientSlug: string,
        apiKey: string,
        backendUrl: string,
    ): Promise<{ success: boolean; error?: string }> {
        try {
            // Path to the deployment package (for reference/future hosting)
            const zipPath = path.join('C:', 'VetraGuard', 'VetraGuard-Sensor-Setup-v1.0.zip');

            // Check if ZIP exists (for logging purposes)
            if (!fs.existsSync(zipPath)) {
                console.warn('Deployment package not found at:', zipPath);
            }

            const emailContent = this.generateEmailHTML(clientName, clientSlug, apiKey, backendUrl);

            const mailOptions = {
                from: {
                    name: 'VetraGuard Security',
                    address: process.env.EMAIL_USER || 'mediterasec@gmail.com',
                },
                to: recipientEmail,
                replyTo: process.env.EMAIL_USER || 'mediterasec@gmail.com',
                subject: `VetraGuard Sensor Installation Package for ${clientName}`,
                html: emailContent,
                headers: {
                    'X-Mailer': 'VetraGuard Security Platform',
                    'X-Priority': '3',
                    'Importance': 'Normal',
                },
                // Note: Removed attachment due to Gmail's 25MB limit (our ZIP is 62MB)
                // File must be hosted separately and downloaded
            };

            await this.transporter.sendMail(mailOptions);

            return { success: true };
        } catch (error) {
            console.error('Email sending error:', error);
            return {
                success: false,
                error: error.message || 'Failed to send email',
            };
        }
    }

    private generateEmailHTML(
        clientName: string,
        clientSlug: string,
        apiKey: string,
        backendUrl: string,
    ): string {
        return `
<!DOCTYPE html>
<html>
<head>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
            line-height: 1.6;
            color: #1a1a1a;
            max-width: 600px;
            margin: 0 auto;
            padding: 20px;
        }
        .header {
            background: linear-gradient(135deg, #1a1a1a 0%, #2d2d2d 100%);
            color: white;
            padding: 30px;
            text-align: center;
            border-radius: 8px 8px 0 0;
        }
        .header h1 {
            margin: 0;
            font-size: 28px;
            font-weight: 700;
        }
        .header p {
            margin: 10px 0 0 0;
            font-size: 14px;
            opacity: 0.9;
        }
        .content {
            background: white;
            padding: 30px;
            border: 1px solid #e0e0e0;
            border-top: none;
        }
        .credentials {
            background: #f8f8f8;
            border: 2px solid #e0e0e0;
            border-radius: 8px;
            padding: 20px;
            margin: 25px 0;
        }
        .credential-item {
            margin: 15px 0;
        }
        .credential-label {
            font-weight: 600;
            color: #666;
            font-size: 12px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 5px;
        }
        .credential-value {
            background: white;
            padding: 10px 15px;
            border-radius: 4px;
            font-family: 'Courier New', monospace;
            font-size: 14px;
            color: #1a1a1a;
            border: 1px solid #d0d0d0;
            word-break: break-all;
        }
        .step {
            margin: 20px 0;
            padding-left: 30px;
            position: relative;
        }
        .step::before {
            content: '✓';
            position: absolute;
            left: 0;
            top: 3px;
            background: #4CAF50;
            color: white;
            width: 20px;
            height: 20px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            font-weight: bold;
        }
        .warning {
            background: #fff3cd;
            border-left: 4px solid #ffc107;
            padding: 15px;
            margin: 20px 0;
            border-radius: 4px;
        }
        .footer {
            background: #f8f8f8;
            padding: 20px;
            text-align: center;
            border-radius: 0 0 8px 8px;
            border: 1px solid #e0e0e0;
            border-top: none;
        }
        .footer p {
            margin: 5px 0;
            font-size: 12px;
            color: #666;
        }
        a {
            color: #dc143c;
            text-decoration: none;
        }
        a:hover {
            text-decoration: underline;
        }
    </style>
</head>
<body>
    <div class="header">
        <h1>🛡️ VetraGuard Sensor Installation</h1>
        <p>Endpoint Protection & Security Monitoring</p>
    </div>
    
    <div class="content">
        <h2>Welcome to VetraGuard, ${clientName}!</h2>
        
        <p>Thank you for choosing VetraGuard for your security monitoring needs. This email contains everything you need to install and activate the VetraGuard Host Sensor on your Windows machines.</p>
        
        <h3>📦 Installation Package</h3>
        <p>To install the VetraGuard Host Sensor, please <strong>contact your administrator</strong> or download the installation package from your designated secure location.</p>
        
        <div class="warning">
            <strong>⚠️ Important:</strong> The installation package (VetraGuard-Sensor-Setup-v1.0.zip, ~62 MB) is too large to attach via email. Your administrator will provide you with the download link or physical media.
        </div>
        
        <p><strong>Package Contents:</strong></p>
        <ul>
            <li>Installation wizard (VetraGuardSensorSetup.exe)</li>
            <li>VetraGuard Host Sensor executable</li>
            <li>Complete installation documentation</li>
        </ul>
        
        <h3>🔑 Your Credentials</h3>
        <p>Use these credentials during installation. <strong>Keep them secure!</strong></p>
        
        <div class="credentials">
            <div class="credential-item">
                <div class="credential-label">Client ID</div>
                <div class="credential-value">${clientSlug}</div>
            </div>
            
            <div class="credential-item">
                <div class="credential-label">API Key</div>
                <div class="credential-value">${apiKey}</div>
            </div>
            
            <div class="credential-item">
                <div class="credential-label">Backend URL</div>
                <div class="credential-value">${backendUrl}</div>
            </div>
        </div>
        
        <h3>📋 Installation Steps</h3>
        <div class="step">
            <strong>Extract the ZIP file</strong> to a temporary folder
        </div>
        <div class="step">
            <strong>Run VetraGuardSensorSetup.exe</strong> as Administrator
        </div>
        <div class="step">
            <strong>Enter your credentials</strong> when prompted
        </div>
        <div class="step">
            <strong>Follow the wizard</strong> - it handles everything automatically!
        </div>
        
        <div class="warning">
            <strong>⚠️ Important:</strong> Administrator privileges are required to install the sensor as a Windows service. Right-click the installer and select "Run as Administrator".
        </div>
        
        <h3>📊 Post-Installation</h3>
        <p>Once installed, your sensors will appear in your VetraGuard dashboard within minutes. You can monitor their status, view alerts, and configure policies from your dashboard.</p>
        
        <h3>💬 Need Help?</h3>
        <p>If you encounter any issues during installation:</p>
        <ul>
            <li>Check the README.md file included in the package</li>
            <li>Review logs at: <code>C:\\ProgramData\\VetraGuard\\sensor.log</code></li>
            <li>Contact support: <a href="mailto:support@vetraguard.io">support@vetraguard.io</a></li>
        </ul>
    </div>
    
    <div class="footer">
        <p><strong>VetraGuard Security Platform</strong></p>
        <p>Advanced Threat Detection & Response</p>
        <p style="margin-top: 15px; opacity: 0.7;">
            This is an automated message. Please do not reply to this email.
        </p>
    </div>
</body>
</html>
        `;
    }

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
}
