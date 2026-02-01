# VetraGuard Backend API

NestJS backend API for VetraGuard IDS/IPS system with PostgreSQL database integration.

## Quick Start

### 1. Prerequisites
- Node.js 18+
- PostgreSQL 14+ with `vetraguard` database created
- Database populated with schema and mock data

### 2. Install Dependencies

```powershell
cd C:\VetraGuard\backend
npm install
```

### 3. Configure Environment

Edit `.env` file and set your PostgreSQL password:

```env
DATABASE_PASSWORD=your_postgres_password_here
```

### 4. Start Development Server

```powershell
npm run start:dev
```

The API will be available at:
- **API**: http://localhost:3001
- **Swagger UI**: http://localhost:3001/api

## Current Implementation Status

### ✅ Completed
- Project structure created
- Dependencies installed (TypeORM, JWT, Swagger, bcrypt)
- Database configuration
- CORS enabled for Next.js frontend
- Swagger API documentation setup
- User entities created

### 🚧 In Progress
- Authentication module (JWT)
- Users, Sensors, Alerts modules
- API endpoints

### 📋 Remaining Work
To complete the full backend implementation, you need to:

1. **Create remaining entities** (sensors, alerts, telemetry, etc.)
2. **Implement authentication module** with JWT
3. **Create CRUD services** for each module
4. **Add API controllers** with routes
5. **Implement authorization guards** (RBAC)

## API Endpoints (Planned)

### Authentication
- `POST /auth/login` - User login
- `POST /auth/logout` - User logout  
- `GET /auth/me` - Get current user

### Users
- `GET /users` - List users
- `GET /users/:id` - Get user details
- `POST /users` - Create user (admin only)
- `PUT /users/:id` - Update user
- `DELETE /users/:id` - Delete user (soft delete)

### Sensors
- `GET /sensors` - List sensors with filters
- `GET /sensors/:id` - Get sensor details
- `POST /sensors` - Register new sensor
- `PUT /sensors/:id` - Update sensor
- `DELETE /sensors/:id` - Remove sensor

### Alerts
- `GET /alerts` - List alerts with filters (severity, state, date range)
- `GET /alerts/:id` - Get alert details
- `PUT /alerts/:id/state` - Update alert state
- `POST /alerts/:id/assign` - Assign alert to user
- `GET /alerts/:id/transitions` - Get state transition history

### Telemetry
- `GET /telemetry/events` - Query telemetry events
- `GET /telemetry/batches` - List telemetry batches
- `GET /telemetry/sensors/:id/latest` - Get latest events from sensor

### Dashboard
- `GET /dashboard/layouts` - Get user's dashboard layouts
- `POST /dashboard/layouts` - Create new layout
- `PUT /dashboard/layouts/:id` - Update layout
- `DELETE /dashboard/layouts/:id` - Delete layout
- `GET /dashboard/stats` - Get dashboard statistics

## Development Guide

### Adding a New Module

Example: Creating the Sensors module

1. **Create entities** (`src/sensors/entities/sensor.entity.ts`):
```typescript
import { Entity, Column, PrimaryGeneratedColumn } from 'typeorm';

@Entity('sensors')
export class Sensor {
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id: number;

  @Column({ name: 'serial_number', unique: true })
  serialNumber: string;

  @Column()
  hostname: string;

  @Column({ name: 'sensor_type' })
  sensorType: string;

  @Column()
  status: string;

  @Column({ name: 'ip_address', type: 'inet', nullable: true })
  ipAddress: string;

  // ... other fields
}
```

2. **Create service** (`src/sensors/sensors.service.ts`):
```typescript
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Sensor } from './entities/sensor.entity';

@Injectable()
export class SensorsService {
  constructor(
    @InjectRepository(Sensor)
    private sensorsRepository: Repository<Sensor>,
  ) {}

  findAll() {
    return this.sensorsRepository.find();
  }

  findOne(id: number) {
    return this.sensorsRepository.findOneBy({ id });
  }

  // ... other methods
}
```

3. **Create controller** (`src/sensors/sensors.controller.ts`):
```typescript
import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SensorsService } from './sensors.service';

@ApiTags('sensors')
@Controller('sensors')
export class SensorsController {
  constructor(private sensorsService: SensorsService) {}

  @Get()
  findAll() {
    return this.sensorsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.sensorsService.findOne(+id);
  }
}
```

4. **Create module** (`src/sensors/sensors.module.ts`):
```typescript
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Sensor } from './entities/sensor.entity';
import { SensorsService } from './sensors.service';
import { SensorsController } from './sensors.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Sensor])],
  controllers: [SensorsController],
  providers: [SensorsService],
  exports: [SensorsService],
})
export class SensorsModule {}
```

## Testing

```powershell
# Unit tests
npm test

# E2E tests
npm run test:e2e

# Test coverage
npm run test:cov
```

## Production Deployment

1. Build the application:
```powershell
npm run build
```

2. Start production server:
```powershell
npm run start:prod
```

3. **Important**: Update `.env` for production:
   - Use strong JWT_SECRET
   - Set DATABASE_PASSWORD
   - Set NODE_ENV=production
   - Configure proper CORS_ORIGIN

## Next Steps

Since this is a large implementation, I recommend proceeding in phases:

### Phase 1: Core Authentication ✅ (Setup Complete)
- [x] Project structure
- [x] Database configuration
- [ ] JWT authentication
- [ ] Login/logout endpoints

### Phase 2: Basic Data Access
- [ ] Users module (list, get)
- [ ] Sensors module (list, get, status)
- [ ] Alerts module (list, get, filter)

### Phase 3: Dashboard Integration
- [ ] Dashboard stats endpoint
- [ ] Recent alerts endpoint
- [ ] Sensor status summary
- [ ] Connect Next.js frontend

### Phase 4: Full CRUD Operations
- [ ] Alert state transitions
- [ ] User management
- [ ] Sensor management
- [ ] RBAC authorization

## Troubleshooting

### Database Connection Errors

If you see `ECONNREFUSED` or connection errors:

1. Check PostgreSQL is running:
```powershell
Get-Service postgresql*
```

2. Verify `.env` credentials match your PostgreSQL setup

3. Test connection manually:
```powershell
psql -h localhost -U postgres -d vetraguard
```

### TypeORM Errors

If entities are not found:
- Ensure all entity files end with `.entity.ts`
- Check `entities` path in `app.module.ts`
- Restart the dev server

## Additional Resources

- [NestJS Documentation](https://docs.nestjs.com)
- [TypeORM Documentation](https://typeorm.io)
- [Passport JWT Strategy](https://docs.nestjs.com/security/authentication)
