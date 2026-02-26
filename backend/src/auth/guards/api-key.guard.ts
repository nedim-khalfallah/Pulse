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

/**
 * Guard for API key authentication (used by sensors for telemetry submission).
 * 
 * Sensors authenticate using the client's API key in the X-API-Key header.
 * This is more appropriate than JWT for machine-to-machine communication.
 * 
 * @example
 * @UseGuards(ApiKeyGuard)
 * @Post('ingest')
 * ingest() { ... }
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
    private readonly logger = new Logger(ApiKeyGuard.name);

    constructor(
        @InjectRepository(Client)
        private clientsRepository: Repository<Client>,
    ) { }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const apiKey = request.headers['x-api-key'];

        if (!apiKey) {
            this.logger.warn('API key missing from request');
            throw new UnauthorizedException('API key required');
        }

        // Validate API key and get associated client
        const client = await this.clientsRepository.findOne({
            where: { apiKey, isActive: true },
        });

        if (!client) {
            this.logger.warn(`Invalid API key attempt: ${apiKey.substring(0, 8)}...`);
            throw new UnauthorizedException('Invalid API key');
        }

        // Attach client info to request for use in controllers
        request.client = {
            id: client.id,
            name: client.name,
            slug: client.slug,
        };

        return true;
    }
}
