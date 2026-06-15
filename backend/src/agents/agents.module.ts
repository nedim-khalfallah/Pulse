import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProvisionToken } from './entities/provision-token.entity';
import { AgentVersionConfig } from './entities/agent-version-config.entity';
import { Sensor } from '../sensors/entities/sensor.entity';
import { Client } from '../clients/entities/client.entity';
import { AgentsService } from './agents.service';
import { AgentsController } from './agents.controller';
import { AgentFleetService } from './agent-fleet.service';
import { AgentsUpdateRetryService } from './agents-update-retry.service';

import { SensorsModule } from '../sensors/sensors.module';
import { NotificationsModule } from '../notifications/notifications.module';

/**
 * AgentsModule — Phase 0 backend foundation for the Pulse unified agent.
 *
 * Adds three capabilities to the existing backend:
 *   1. Provision token lifecycle (generate, exchange, invalidate)
 *   2. Update-check endpoint (semver comparison + signed download URL)
 *   3. Trigger-update flag on sensor rows
 *
 * Does NOT modify existing sensors module or MQTT routing.
 */
@Module({
    imports: [
        TypeOrmModule.forFeature([
            ProvisionToken,
            AgentVersionConfig,
            Sensor,
            Client,
        ]),
        forwardRef(() => SensorsModule),
        NotificationsModule,
    ],
    controllers: [
        AgentsController,
    ],
    providers: [
        AgentsService,
        AgentFleetService,
        AgentsUpdateRetryService,
    ],
    exports: [
        AgentsService,
        AgentFleetService,
    ],
})
export class AgentsModule {}
