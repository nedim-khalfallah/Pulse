import {
    Injectable,
    NestInterceptor,
    ExecutionContext,
    CallHandler,
    Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from '../../logs/entities/audit-log.entity';

/**
 * Global audit logging interceptor.
 * Captures all HTTP requests and logs them for compliance and security auditing.
 */
@Injectable()
export class AuditLoggerInterceptor implements NestInterceptor {
    private readonly logger = new Logger(AuditLoggerInterceptor.name);

    // Sensitive fields to exclude from logging
    private readonly SENSITIVE_FIELDS = [
        'password',
        'currentPassword',
        'newPassword',
        'token',
        'apiKey',
        'secret',
        'authorization',
    ];

    // Exempt paths that shouldn't be audited (too noisy)
    private readonly EXEMPT_PATHS = [
        '/health',
        '/metrics',
        '/favicon.ico',
    ];

    constructor(
        @InjectRepository(AuditLog)
        private auditLogRepository: Repository<AuditLog>,
    ) { }

    intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
        const request = context.switchToHttp().getRequest();
        const response = context.switchToHttp().getResponse();

        const { method, url, ip, headers } = request;
        const userAgent = headers['user-agent'] || 'unknown';
        const startTime = Date.now();

        // Skip exempt paths
        if (this.EXEMPT_PATHS.some(path => url.startsWith(path))) {
            return next.handle();
        }

        return next.handle().pipe(
            tap({
                next: async (data) => {
                    try {
                        await this.logRequest(request, response, startTime, 'success');
                    } catch (error) {
                        this.logger.error(`Failed to save audit log: ${error.message}`);
                    }
                },
                error: async (error) => {
                    try {
                        await this.logRequest(request, response, startTime, 'error', error);
                    } catch (logError) {
                        this.logger.error(`Failed to save error audit log: ${logError.message}`);
                    }
                },
            }),
        );
    }

    private async logRequest(
        request: any,
        response: any,
        startTime: number,
        result: 'success' | 'error',
        error?: any,
    ) {
        const { method, url, ip, headers, body, params, query, user } = request;
        const duration = Date.now() - startTime;

        // Extract user information if authenticated
        const userId = user?.sub || user?.userId || null;
        const clientId = user?.clientId || null;

        // Sanitize request body (remove sensitive fields)
        const sanitizedBody = this.sanitizeObject(body);

        // Determine action from method and path
        const action = this.determineAction(method, url);

        // Determine resource from path
        const resource = this.extractResource(url);

        // Create audit log entry
        const auditLog = this.auditLogRepository.create({
            userId,
            clientId,
            action,
            resource,
            method,
            path: url,
            statusCode: response.statusCode,
            ipAddress: this.extractIP(ip, headers),
            userAgent: headers['user-agent'] || null,
            requestBody: sanitizedBody ? JSON.stringify(sanitizedBody) : null,
            queryParams: query && Object.keys(query).length > 0 ? JSON.stringify(query) : null,
            result,
            errorMessage: error ? error.message : null,
            duration,
        } as any); // Type assertion to bypass TypeORM type inference issue

        await this.auditLogRepository.save(auditLog);

        // Log to console for immediate visibility
        const logMessage = `[AUDIT] ${method} ${url} - User: ${userId || 'anonymous'} - Status: ${response.statusCode} - ${duration}ms`;

        if (result === 'success') {
            this.logger.log(logMessage);
        } else {
            this.logger.warn(`${logMessage} - Error: ${error?.message}`);
        }
    }

    /**
     * Remove sensitive fields from object
     */
    private sanitizeObject(obj: any): any {
        if (!obj || typeof obj !== 'object') {
            return obj;
        }

        const sanitized = Array.isArray(obj) ? [] : {};

        for (const key in obj) {
            if (this.SENSITIVE_FIELDS.some(field => key.toLowerCase().includes(field.toLowerCase()))) {
                sanitized[key] = '[REDACTED]';
            } else if (typeof obj[key] === 'object' && obj[key] !== null) {
                sanitized[key] = this.sanitizeObject(obj[key]);
            } else {
                sanitized[key] = obj[key];
            }
        }

        return sanitized;
    }

    /**
     * Determine action from HTTP method and path
     */
    private determineAction(method: string, path: string): string {
        const lowerPath = path.toLowerCase();

        // Special cases
        if (lowerPath.includes('/login')) return 'login';
        if (lowerPath.includes('/logout')) return 'logout';
        if (lowerPath.includes('/register')) return 'register';
        if (lowerPath.includes('/password')) return 'change_password';
        if (lowerPath.includes('/delete')) return 'delete';
        if (lowerPath.includes('/update')) return 'update';

        // Default based on HTTP method
        switch (method.toUpperCase()) {
            case 'GET':
                return 'read';
            case 'POST':
                return 'create';
            case 'PUT':
            case 'PATCH':
                return 'update';
            case 'DELETE':
                return 'delete';
            default:
                return method.toLowerCase();
        }
    }

    /**
     * Extract resource name from path
     */
    private extractResource(path: string): string {
        // Remove query params
        const cleanPath = path.split('?')[0];

        // Extract first path segment after /api (if present)
        const segments = cleanPath.split('/').filter(s => s);

        if (segments.length === 0) return 'root';
        if (segments[0] === 'api' && segments.length > 1) return segments[1];

        return segments[0];
    }

    /**
     * Extract real IP from headers (handle proxies)
     */
    private extractIP(ip: string, headers: any): string {
        return (
            headers['x-forwarded-for']?.split(',')[0] ||
            headers['x-real-ip'] ||
            ip ||
            'unknown'
        );
    }
}
