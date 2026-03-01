import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { UsersService } from '../users/users.service';

async function bootstrap() {
    const app = await NestFactory.createApplicationContext(AppModule);
    const usersService = app.get(UsersService);

    const email = 'superadmin@vetraguard.local';
    console.log(`Checking roles for ${email}...`);

    const user = await usersService.findByEmailWithClient(email); // This just gets user + client
    if (!user) {
        console.log('User not found!');
        await app.close();
        return;
    }

    // Manually fetch with roles using my new method (this tests if the method works too!)
    try {
        const userWithRoles = await usersService.findByIdWithRoles(parseInt(user.id));
        console.log('User found:', userWithRoles.email);
        console.log('Roles:', JSON.stringify(userWithRoles.userRoles, null, 2));

        const hasSuperAdmin = userWithRoles.userRoles.some(ur => ur.role?.name === 'super_admin');
        console.log('Has super_admin role?', hasSuperAdmin);
    } catch (e) {
        console.error('Error fetching roles:', e);
    }

    await app.close();
}

bootstrap();
