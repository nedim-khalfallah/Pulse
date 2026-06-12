import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AuditLoggerInterceptor } from './common/interceptors/audit-logger.interceptor';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { SensorsModule } from './sensors/sensors.module';
import { AlertsModule } from './alerts/alerts.module';
import { TelemetryModule } from './telemetry/telemetry.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { SignaturesModule } from './signatures/signatures.module';
import { ClientsModule } from './clients/clients.module';
import { SuperAdminModule } from './superadmin/superadmin.module';
import { LogsModule } from './logs/logs.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReportsModule } from './reports/reports.module';
import { HealthModule } from './health/health.module';
import { MetricsModule } from './metrics/metrics.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { MlModule } from './ml/ml.module';
import { AgentsModule } from './agents/agents.module';
import { DownloadModule } from './download/download.module';
import { ThreatIntelModule } from './threat-intel/threat-intel.module';
import { ExclusionsModule } from './exclusions/exclusions.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { TenantContextMiddleware } from './common/middleware/tenant-context.middleware';
import { DashboardReadOnlyGuard } from './auth/guards/dashboard-read-only.guard';
import { OnboardingModule } from './onboarding/onboarding.module';
import { AccountModule } from './account/account.module';
import { PaymentsModule } from './payments/payments.module';


@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    // Cron job scheduler
    ScheduleModule.forRoot(),

    // Rate Limiting - Multiple tiers for security

    ThrottlerModule.forRoot({
      throttlers: [
        {
          name: 'short',
          ttl: 1000,    // 1 second window
          limit: 60,    // 60 requests per second (dashboard fires many parallel calls on load)
        },
        {
          name: 'medium',
          ttl: 60000,   // 1 minute window
          limit: 500,   // 500 requests per minute
        },
        {
          name: 'long',
          ttl: 3600000, // 1 hour window
          limit: 2000,  // 2000 requests per hour
        },
      ],
    }),

    // Database
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get('DATABASE_HOST'),
        port: configService.get<number>('DATABASE_PORT'),
        username: configService.get('DATABASE_USER'),
        password: configService.get('DATABASE_PASSWORD'),
        database: configService.get('DATABASE_NAME'),
        entities: [__dirname + '/**/*.entity{.ts,.js}'],
        synchronize: false, // Use migrations in production
        logging: configService.get('NODE_ENV') === 'development',
      }),
    }),

    // Feature modules
    ClientsModule,
    AuthModule,
    UsersModule,
    SensorsModule,
    AlertsModule,
    TelemetryModule,
    DashboardModule,
    SignaturesModule,
    SuperAdminModule,
    LogsModule,
    NotificationsModule, // WebSocket support for real-time updates
    ReportsModule,
    HealthModule,
    MetricsModule,
    IntegrationsModule,
    MlModule,
    AgentsModule,
    DownloadModule,
    ThreatIntelModule,
    ExclusionsModule,
    OnboardingModule,
    AccountModule,
    PaymentsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Global rate limiting guard
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    // Global dashboard read-only guard
    {
      provide: APP_GUARD,
      useClass: DashboardReadOnlyGuard,
    },
    // Global audit logging interceptor
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditLoggerInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
    /**
     * Register the tenant-context middleware globally.
     * Sets app.current_client_id on the PostgreSQL session for every
     * authenticated request, enabling Row-Level Security enforcement.
     */
    configure(consumer: MiddlewareConsumer) {
        consumer
            .apply(TenantContextMiddleware)
            .forRoutes('*');
    }
}
