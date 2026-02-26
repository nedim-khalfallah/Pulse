import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { UsersService } from '../users/users.service';

async function bootstrap() {
    const app = await NestFactory.createApplicationContext(AppModule);
    const usersService = app.get(UsersService);

    // Get all active users and check their permissions
    const users = ['admin@vetraguard.com', 'admin@vetraguard.local', 'superadmin@vetraguard.local'];

    for (const email of users) {
        console.log(`\n=== Checking ${email} ===`);
        const user = await usersService.findByEmail(email);

        if (!user) {
            console.log('User not found');
            continue;
        }

        console.log(`User ID: ${user.id}, Email: ${user.email}, Active: ${user.isActive}`);

        try {
            const { roles, permissions } = await usersService.findByIdWithRolesAndPermissions(parseInt(user.id));
            console.log(`Roles: [${roles.join(', ')}]`);
            console.log(`Permissions: [${permissions.join(', ')}]`);
        } catch (e) {
            console.error('Error:', e.message);
        }
    }

    await app.close();
}

bootstrap();
