import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProvisionToken } from './entities/provision-token.entity';
import { AgentVersionConfig } from './entities/agent-version-config.entity';
import { Sensor } from '../sensors/entities/sensor.entity';
import { AgentsService } from './agents.service';
import { AgentsController } from './agents.controller';

import { SensorsModule } from '../sensors/sensors.module';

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
        ]),
        forwardRef(() => SensorsModule),
    ],
    controllers: [
        AgentsController,
    ],
    providers: [
        AgentsService,
    ],
    exports: [
        AgentsService,
    ],
})
export class AgentsModule {}
