import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { TenantContextStore } from '../logger/tenant-context.store';

/**
 * TenantContextMiddleware
 *
 * Scopes the current request execution context with the client ID (tenant context).
 * The custom pg driver connection hook (in main.ts) automatically resolves this 
 * context at query execution time and applies the `app.current_client_id` session
 * variable dynamically.
 */
@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
    private readonly logger = new Logger(TenantContextMiddleware.name);

    async use(req: Request, res: Response, next: NextFunction) {
        let clientId: number | null = null;
        
        // 1. Try to read clientId from decoded token in req.user
        const user = (req as any).user;
        if (user?.clientId) {
            clientId = Number(user.clientId);
        }

        // 2. Fallback: Parse the JWT token directly from Authorization header
        if (!clientId) {
            const authHeader = req.headers.authorization;
            if (authHeader && authHeader.startsWith('Bearer ')) {
                const token = authHeader.substring(7);
                try {
                    const parts = token.split('.');
                    if (parts.length === 3) {
                        const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
                        if (payload && payload.clientId) {
                            clientId = Number(payload.clientId);
                        }
                    }
                } catch (err) {
                    // Safe decoding fallback
                }
            }
        }

        // Wrap execution in TenantContextStore so DbLogger can capture clientId and
        // the pg Pool interceptor can apply it to database connections.
        if (clientId) {
            await TenantContextStore.run(clientId, async () => {
                next();
            });
        } else {
            next();
        }
    }
}

