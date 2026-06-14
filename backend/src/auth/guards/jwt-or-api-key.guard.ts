import {
    Injectable,
    CanActivate,
    ExecutionContext,
    UnauthorizedException,
    Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Client } from '../../clients/entities/client.entity';
import { JwtAuthGuard } from './jwt-auth.guard';

/**
 * Guard that allows authentication via either a valid JWT (from user dashboards)
 * or a valid X-API-Key header (from Pulse system tray or agents).
 */
@Injectable()
export class JwtOrApiKeyGuard implements CanActivate {
    private readonly logger = new Logger(JwtOrApiKeyGuard.name);
    private readonly jwtAuthGuard = new JwtAuthGuard();

    constructor(
        @InjectRepository(Client)
        private clientsRepository: Repository<Client>,
    ) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const apiKey = request.headers['x-api-key'];

        if (apiKey) {
            // Validate API key and get associated client
            const client = await this.clientsRepository.findOne({
                where: { apiKey, isActive: true },
            });

            if (!client) {
                this.logger.warn(`Invalid API key attempt: ${apiKey.substring(0, 8)}...`);
                throw new UnauthorizedException('Invalid API key');
            }

            // Attach client info to request for use in controllers/services
            request.client = {
                id: client.id,
                name: client.name,
                slug: client.slug,
            };

            return true;
        }

        // Otherwise fallback to JWT validation
        return this.jwtAuthGuard.canActivate(context) as Promise<boolean>;
    }
}
