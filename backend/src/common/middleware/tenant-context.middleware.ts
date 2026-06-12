import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { DataSource } from 'typeorm';
import { TenantContextStore } from '../logger/tenant-context.store';

/**
 * TenantContextMiddleware
 *
 * Sets the PostgreSQL session variable `app.current_client_id` at the start
 * of every authenticated request. This variable is read by the Row-Level
 * Security (RLS) policies on alerts, sensors, users, and audit_logs tables,
 * ensuring each tenant can only ever see their own data.
 *
 * How it works:
 *   1. The JWT strategy attaches `request.user.clientId` on every
 *      authenticated route (see auth/strategies/jwt.strategy.ts).
 *   2. This middleware runs before any controller, reads clientId from the
 *      decoded JWT, and sets it as a PostgreSQL session variable.
 *   3. PostgreSQL RLS policies check `current_setting('app.current_client_id')`
 *      on every query — rows not matching are silently filtered out.
 *
 * Superadmin bypass:
 *   Superadmin routes do NOT call SET app.current_client_id, so the session
 *   variable is absent. The RLS `superadmin_bypass` policy allows queries
 *   with no client context to see all rows.
 *
 * Important: TypeORM's connection pool reuses connections. We use
 * `SET LOCAL` (not `SET`) so the variable is scoped to the current
 * transaction and automatically reset when the connection is returned
 * to the pool, preventing context leaking between requests.
 */
@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
    private readonly logger = new Logger(TenantContextMiddleware.name);

    constructor(private readonly dataSource: DataSource) {}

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

        // Wrap execution in TenantContextStore so DbLogger can capture clientId
        if (clientId) {
            await TenantContextStore.run(clientId, async () => {
                try {
                    // Use a raw query runner to set the session variable.
                    // SET LOCAL is transaction-scoped — automatically cleared when
                    // the connection is released back to the TypeORM pool.
                    const queryRunner = this.dataSource.createQueryRunner();
                    await queryRunner.connect();

                    try {
                        await queryRunner.startTransaction();
                        await queryRunner.query(
                            `SELECT set_config('app.current_client_id', $1, true)`,
                            [clientId!.toString()]
                        );

                        // Attach the query runner to the request so controllers
                        // can use it for transactional operations if needed.
                        (req as any).tenantQueryRunner = queryRunner;

                        // Ensure the transaction is committed and runner released
                        // when the response finishes or the request closes.
                        const cleanup = async () => {
                            try {
                                if (!queryRunner.isReleased) {
                                    if (queryRunner.isTransactionActive) {
                                        await queryRunner.commitTransaction();
                                    }
                                    await queryRunner.release();
                                }
                            } catch (releaseErr) {
                                this.logger.warn(`QueryRunner release error: ${releaseErr.message}`);
                            }
                        };
                        res.on('finish', cleanup);
                        res.on('close', cleanup);
                    } catch (queryErr) {
                        await queryRunner.release();
                        throw queryErr;
                    }
                } catch (err) {
                    // Non-fatal: log the error but let the request continue.
                    this.logger.error(`Failed to set tenant context: ${err.message}`);
                }

                next();
            });
        } else {
            next();
        }
    }
}
