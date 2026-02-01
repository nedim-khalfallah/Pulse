import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { UserCredential } from '../users/entities/user-credential.entity';
import { Client } from '../clients/entities/client.entity';
import { Role } from '../users/entities/role.entity';
import { UserRole } from '../users/entities/user-role.entity';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';

async function bootstrap() {
    const app = await NestFactory.createApplicationContext(AppModule);

    const userRepository = app.get<Repository<User>>(getRepositoryToken(User));
    const credentialRepository = app.get<Repository<UserCredential>>(getRepositoryToken(UserCredential));
    const clientRepository = app.get<Repository<Client>>(getRepositoryToken(Client));
    const roleRepository = app.get<Repository<Role>>(getRepositoryToken(Role));
    const userRoleRepository = app.get<Repository<UserRole>>(getRepositoryToken(UserRole));

    console.log('Starting seed...');

    // 1. Create System Client
    let client = await clientRepository.findOne({ where: { slug: 'system' } });
    if (!client) {
        console.log('Creating System client...');
        client = clientRepository.create({
            name: 'VetraGuard System',
            slug: 'system',
            isActive: true,
            contactEmail: 'system@vetraguard.local',
        });
        client = await clientRepository.save(client);
        console.log('System client created.');
    } else {
        console.log('System client already exists.');
    }

    // 2. Ensure Super Admin Role Exists
    let role = await roleRepository.findOne({ where: { name: 'super_admin' } });
    if (!role) {
        console.log('Creating super_admin role...');
        role = roleRepository.create({
            name: 'super_admin',
            description: 'Super Administrator with full system access',
            isSystemRole: true,
        });
        role = await roleRepository.save(role);
        console.log('super_admin role created.');
    } else {
        console.log('super_admin role exists.');
    }

    // 3. Create Super Admin User
    const email = 'superadmin@vetraguard.local';
    let user = await userRepository.findOne({ where: { email } });

    if (!user) {
        console.log('Creating Super Admin user...');
        user = userRepository.create({
            clientId: client.id,
            email,
            fullName: 'Super Administrator',
            isActive: true,
        });
        user = await userRepository.save(user);
        console.log('Super Admin user created.');

        // 4. Create Credentials
        console.log('Creating credentials...');
        const saltRounds = 10;
        const passwordHash = await bcrypt.hash('SuperAdmin123!', saltRounds);

        const credential = credentialRepository.create({
            userId: user.id,
            passwordHash,
            mustChangePassword: false,
        });
        await credentialRepository.save(credential);
        console.log('Credentials created.');
    } else {
        console.log('Super Admin user already exists. Updating password...');
        // Update password just in case
        const saltRounds = 10;
        const passwordHash = await bcrypt.hash('SuperAdmin123!', saltRounds);

        let credential = await credentialRepository.findOne({ where: { userId: user.id } });
        if (credential) {
            credential.passwordHash = passwordHash;
            await credentialRepository.save(credential);
        } else {
            credential = credentialRepository.create({
                userId: user.id,
                passwordHash,
                mustChangePassword: false,
            });
            await credentialRepository.save(credential);
        }
        console.log('Password updated to default: SuperAdmin123!');
    }

    // 5. Assign Role
    const userRole = await userRoleRepository.findOne({ where: { userId: user.id, roleId: role.id } });
    if (!userRole) {
        console.log('Assigning super_admin role to user...');
        const newUserRole = userRoleRepository.create({
            userId: user.id,
            roleId: role.id,
        });
        await userRoleRepository.save(newUserRole);
        console.log('Role assigned.');
    } else {
        console.log('User already has super_admin role.');
    }

    await app.close();
    console.log('Seed completed successfully.');
}

bootstrap();
