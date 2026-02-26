import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/entities/user-role.entity';
import { Role } from '../users/entities/role.entity';
import { Repository } from 'typeorm';

async function bootstrap() {
    const email = 'knediem@gmail.com';
    console.log(`Assigning admin role to: ${email}\n`);

    const app = await NestFactory.createApplicationContext(AppModule);
    const userRepo = app.get<Repository<User>>(getRepositoryToken(User));
    const roleRepo = app.get<Repository<Role>>(getRepositoryToken(Role));
    const userRoleRepo = app.get<Repository<UserRole>>(getRepositoryToken(UserRole));

    // Find user
    const user = await userRepo.findOne({ where: { email } });
    if (!user) {
        console.log('ERROR: User not found!');
        await app.close();
        return;
    }
    console.log(`Found user: ID=${user.id}, Email=${user.email}`);

    // Find admin role
    const adminRole = await roleRepo.findOne({ where: { name: 'admin' } });
    if (!adminRole) {
        console.log('ERROR: Admin role not found!');
        await app.close();
        return;
    }
    console.log(`Found admin role: ID=${adminRole.id}`);

    // Check if already assigned
    const existing = await userRoleRepo.findOne({
        where: { userId: user.id, roleId: adminRole.id }
    });

    if (existing) {
        console.log('User already has admin role assigned');
    } else {
        console.log('Assigning admin role to user...');
        const userRole = userRoleRepo.create({ userId: user.id, roleId: adminRole.id });
        await userRoleRepo.save(userRole);
        console.log('Done! Admin role assigned successfully.');
    }

    await app.close();
}

bootstrap();
