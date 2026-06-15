import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import { Pool } from 'pg';
import { TenantContextStore } from './common/logger/tenant-context.store';
import { AppModule } from './app.module';
import { DbLogger } from './common/logger/db-logger';

// Override Pool.prototype.connect to set PostgreSQL session variable for RLS
const originalConnect = Pool.prototype.connect;
Pool.prototype.connect = function (callback?: any) {
  if (callback) {
    return originalConnect.call(this, (err: any, client: any, release: any) => {
      if (err || !client) {
        return callback(err, client, release);
      }
      const clientId = TenantContextStore.getClientId();
      const val = clientId !== null ? clientId.toString() : '';
      client.query(`SELECT set_config('app.current_client_id', $1, true)`, [val], (queryErr: any) => {
        callback(queryErr || err, client, release);
      });
    });
  }

  return originalConnect.call(this).then(async (client: any) => {
    try {
      const clientId = TenantContextStore.getClientId();
      const val = clientId !== null ? clientId.toString() : '';
      await client.query(`SELECT set_config('app.current_client_id', $1, true)`, [val]);
      return client;
    } catch (err) {
      client.release();
      throw err;
    }
  });
};


async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });

  // Enable database backed logger
  app.useLogger(app.get(DbLogger));

  // Security headers
  app.use(helmet({
    contentSecurityPolicy: process.env.NODE_ENV === 'production' ? undefined : false,
    crossOriginEmbedderPolicy: false, // Allow embedding for Swagger UI
  }));

  // Split CORS_ORIGIN by space or comma to support multiple production subdomains
  const prodOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(/[\s,]+/)
    : [];

  // Enable CORS for Next.js frontend (restrict in production)
  const corsOrigins = [
    'http://localhost:3000',   // Admin Dashboard (Dev)
    'http://localhost:3002',   // SuperAdmin Dashboard (Dev)
    'https://localhost',       // Nginx Secure Proxy (Production/Docker)
    'http://localhost',        // Nginx HTTP Proxy (Production/Docker)
    ...prodOrigins,
  ].filter(Boolean) as string[];

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key'],
  });

  // Enable validation pipes with security settings
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,           // Strip unknown properties
      forbidNonWhitelisted: true, // Throw on unknown properties (security)
      transform: true,           // Auto-transform to DTO types
      transformOptions: {
        enableImplicitConversion: true,
      },
      disableErrorMessages: process.env.NODE_ENV === 'production', // Don't leak info in prod
    }),
  );

  // Set global prefix for all routes with versioning
  app.setGlobalPrefix('api/v1');

  // Swagger API documentation (only in development)
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('VetraGuard API')
      .setDescription(`
# VetraGuard IDS/IPS Backend API
Enterprise-grade security monitoring and intrusion detection system.

## Authentication
Most endpoints require JWT authentication. To authenticate:
1. Login using POST /api/v1/auth/login
2. Copy the access_token from response
3. Click "Authorize" button and enter: Bearer <access_token>

## Rate Limiting
- Login: 5 attempts/min, 20/hour
- Password change: 3 attempts/min, 10/hour  
- General: 100 requests/min

## Common HTTP Status Codes
- 200: Success
- 201: Created
- 400: Bad Request (validation error)
- 401: Unauthorized
- 403: Forbidden (insufficient permissions)
- 404: Not Found
- 409: Conflict (duplicate)
- 429: Too Many Requests (rate limit)
- 500: Server Error

## Pagination 
Query params: page (default: 1), limit (default: 10, max: 100)

## Versioning
Current version: v1. All endpoints prefixed with /api/v1
      `)
      .setVersion('1.0.0')
      .addBearerAuth({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Enter JWT token',
      }, 'JWT')
      .addApiKey({
        type: 'apiKey',
        name: 'X-API-Key',
        in: 'header',
        description: 'API Key for machine-to-machine authentication',
      }, 'X-API-Key')
      .addTag('auth', 'Authentication and user management')
      .addTag('users', 'User operations (requires permissions)')
      .addTag('alerts', 'Security alerts and incidents')
      .addTag('sensors', 'Sensor management')
      .addTag('clients', 'Multi-tenant management (SuperAdmin only)')
      .addTag('telemetry', 'Telemetry data from sensors')
      .addTag('logs', 'System and audit logs')
      .addTag('reports', 'Report generation')
      .addTag('metrics', 'System metrics')
      .addTag('health', 'Health checks')
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api-docs', app, document, {
      customSiteTitle: 'VetraGuard API Documentation',
      customCss: '.swagger-ui .topbar { display: none }',
      swaggerOptions: {
        persistAuthorization: true,
        docExpansion: 'list',
        filter: true,
        showRequestDuration: true,
      },
    });
  }

  const port = process.env.PORT || 3001;
  await app.listen(port);

  console.log(`\n=================================================================`);
  console.log(` VetraGuard Backend API`);
  console.log(`=================================================================`);
  console.log(` Application is running on: http://localhost:${port}`);
  if (process.env.NODE_ENV !== 'production') {
    console.log(` Swagger UI: http://localhost:${port}/api-docs`);
  }
  console.log(` Security: Helmet enabled, Rate limiting active`);
  console.log(`=================================================================\n`);
}

bootstrap();

