import { DocumentBuilder } from '@nestjs/swagger';

/**
 * Enhanced Swagger Configuration for VetraGuard API
 * Provides comprehensive API documentation with examples, error schemas, and security information
 */
export function createSwaggerConfig() {
    return new DocumentBuilder()
        .setTitle('VetraGuard API')
        .setDescription(`
# VetraGuard IDS/IPS Backend API

Enterprise-grade security monitoring and intrusion detection system API.

## Authentication

Most endpoints require JWT authentication. To authenticate:

1. **Login** using \`POST /api/v1/auth/login\` with email and password
2. **Copy the access_token** from the response
3. **Click "Authorize"** button above and enter: \`Bearer <access_token>\`
4. **Make authenticated requests** to protected endpoints

Example login request:
\`\`\`json
{
  "email": "admin@vetraguard.com",
  "password": "Admin123!"
}
\`\`\`

## Rate Limiting

API endpoints are rate-limited to prevent abuse:
- Login: 5 attempts/minute, 20/hour
- Password change: 3 attempts/minute, 10/hour
- General endpoints: 100 requests/minute

## Error Responses

All errors follow a consistent format:

\`\`\`json
{
  "statusCode": 400,
  "message": "Error description" | ["error1", "error2"],
  "error": "Error Type"
}
\`\`\`

Common HTTP status codes:
- **200**: Success
- **201**: Resource created
- **400**: Bad request (validation error)
- **401**: Unauthorized (authentication required)
- **403**: Forbidden (insufficient permissions)
- **404**: Not found
- **409**: Conflict (duplicate resource)
- **429**: Too many requests (rate limit exceeded)
- **500**: Internal server error

## Pagination

List endpoints support pagination with query parameters:
- \`page\`: Page number (default: 1)
- \`limit\`: Items per page (default: 10, max: 100)

## Filtering

Many endpoints support filtering:
- \`startDate\`, \`endDate\`: Date range filters
- \`severity\`: Alert severity (critical, high, medium, low, info)
- \`state\`: Alert state (new, acknowledged, investigating, resolved, false_positive)
- \`isActive\`: Boolean filter for active/inactive resources

## Versioning

Current API version: **v1**  
All endpoints are prefixed with \`/api/v1\`

Base URL: \`http://localhost:3001/api/v1\`
        `)
        .setVersion('1.0.0')
        .addBearerAuth(
            {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT',
                name: 'Authorization',
                description: 'Enter JWT token',
                in: 'header',
            },
            'JWT'
        )
        .addApiKey(
            {
                type: 'apiKey',
                name: 'X-API-Key',
                in: 'header',
                description: 'API Key for machine-to-machine authentication (alternative to JWT)',
            },
            'X-API-Key'
        )
        .addTag('auth', 'Authentication and user management')
        .addTag('users', 'User CRUD operations (requires appropriate permissions)')
        .addTag('alerts', 'Security alerts and incidents')
        .addTag('sensors', 'Sensor management and status monitoring')
        .addTag('clients', 'Multi-tenant client management (SuperAdmin only)')
        .addTag('telemetry', 'Telemetry data from sensors')
        .addTag('logs', 'System and audit logs')
        .addTag('reports', 'Report generation and export')
        .addTag('metrics', 'System metrics and statistics')
        .addTag('health', 'System health checks')
        .addServer('http://localhost:3001', 'Development Server')
        .addServer('https://api.vetraguard.com', 'Production Server')
        .build();
}

/**
 * Common error response schemas for reuse across controllers
 */
export const CommonErrorSchemas = {
    BadRequest: {
        status: 400,
        description: 'Bad Request - Invalid input or validation error',
        schema: {
            example: {
                statusCode: 400,
                message: ['email must be an email', 'password should not be empty'],
                error: 'Bad Request'
            }
        }
    },
    Unauthorized: {
        status: 401,
        description: 'Unauthorized - Missing or invalid authentication',
        schema: {
            example: {
                statusCode: 401,
                message: 'Unauthorized',
                error: 'Unauthorized'
            }
        }
    },
    Forbidden: {
        status: 403,
        description: 'Forbidden - Insufficient permissions',
        schema: {
            example: {
                statusCode: 403,
                message: 'Insufficient permissions. Required: alerts.read',
                error: 'Forbidden'
            }
        }
    },
    NotFound: {
        status: 404,
        description: 'Not Found - Resource does not exist',
        schema: {
            example: {
                statusCode: 404,
                message: 'Resource not found',
                error: 'Not Found'
            }
        }
    },
    Conflict: {
        status: 409,
        description: 'Conflict - Resource already exists',
        schema: {
            example: {
                statusCode: 409,
                message: 'User with email admin@example.com already exists',
                error: 'Conflict'
            }
        }
    },
    TooManyRequests: {
        status: 429,
        description: 'Too Many Requests - Rate limit exceeded',
        schema: {
            example: {
                statusCode: 429,
                message: 'ThrottlerException: Too Many Requests',
                error: 'Too Many Requests'
            }
        }
    },
    InternalServerError: {
        status: 500,
        description: 'Internal Server Error',
        schema: {
            example: {
                statusCode: 500,
                message: 'Internal server error',
                error: 'Internal Server Error'
            }
        }
    }
};
