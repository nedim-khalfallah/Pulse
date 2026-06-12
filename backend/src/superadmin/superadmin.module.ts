import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SuperAdminUsersController } from './users/superadmin-users.controller';
import { SuperAdminUsersService } from './users/superadmin-users.service';
import { SuperAdminSensorsController } from './sensors/superadmin-sensors.controller';
import { SuperAdminSensorsService } from './sensors/superadmin-sensors.service';
import { SuperAdminAlertsController } from './alerts/superadmin-alerts.controller';
import { SuperAdminAlertsService } from './alerts/superadmin-alerts.service';
import { SuperAdminLogsController } from './logs/superadmin-logs.controller';
import { SuperAdminLogsService } from './logs/superadmin-logs.service';
import { SuperAdminFinanceController } from './finance/superadmin-finance.controller';
import { SuperAdminFinanceService } from './finance/superadmin-finance.service';
import { GlobalConfigModule } from './config/global-config.module';
import { HealthModule } from './health/health.module';
import { AlertsModule } from '../alerts/alerts.module';
import { AgentsModule } from '../agents/agents.module';
import { User } from '../users/entities/user.entity';
import { UserCredential } from '../users/entities/user-credential.entity';
import { UserRole } from '../users/entities/user-role.entity';
import { Role } from '../users/entities/role.entity';
import { Sensor } from '../sensors/entities/sensor.entity';
import { SensorMetadata } from '../sensors/entities/sensor-metadata.entity';
import { Alert, AlertStateTransition } from '../alerts/entities/alert.entity';
import { TelemetryEvent } from '../telemetry/entities/telemetry.entity';
import { Client } from '../clients/entities/client.entity';
import { PricingPlan } from './finance/entities/pricing-plan.entity';
import { Addon } from './finance/entities/addon.entity';
import { AgentVersionConfig } from '../agents/entities/agent-version-config.entity';

@Module({
    imports: [
        GlobalConfigModule,
        HealthModule,
        AlertsModule,
        AgentsModule,
        TypeOrmModule.forFeature([
            User,
            UserCredential,
            UserRole,
            Role,
            Sensor,
            SensorMetadata,
            Alert,
            AlertStateTransition,
            TelemetryEvent,
            Client,
            PricingPlan,
            Addon,
            AgentVersionConfig,
        ]),
    ],

    controllers: [
        SuperAdminUsersController,
        SuperAdminSensorsController,
        SuperAdminAlertsController,
        SuperAdminLogsController,
        SuperAdminFinanceController,
    ],
    providers: [
        SuperAdminUsersService,
        SuperAdminSensorsService,
        SuperAdminAlertsService,
        SuperAdminLogsService,
        SuperAdminFinanceService,
    ],
    exports: [
        SuperAdminUsersService,
        SuperAdminSensorsService,
        SuperAdminAlertsService,
        SuperAdminLogsService,
        SuperAdminFinanceService,
    ],
})
export class SuperAdminModule { }
