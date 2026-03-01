import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/entities/user-role.entity';
import { Role } from '../users/entities/role.entity';
import { Permission } from '../users/entities/permission.entity';
import { RolePermission } from '../users/entities/role-permission.entity';
import { Repository } from 'typeorm';

const ADMIN_PERMISSIONS = [
    // Dashboard access
    { name: 'dashboard.read', resource: 'dashboard', action: 'read', description: 'View dashboard' },
    // Alerts
    { name: 'alerts.read', resource: 'alerts', action: 'read', description: 'View alerts' },
    { name: 'alerts.write', resource: 'alerts', action: 'write', description: 'Modify alerts' },
    // Sensors
    { name: 'sensors.read', resource: 'sensors', action: 'read', description: 'View sensors' },
    { name: 'sensors.write', resource: 'sensors', action: 'write', description: 'Modify sensors' },
    // Users (limited)
    { name: 'users.read', resource: 'users', action: 'read', description: 'View users' },
    // Logs
    { name: 'logs.read', resource: 'logs', action: 'read', description: 'View logs' },
    // Reports
    { name: 'reports.read', resource: 'reports', action: 'read', description: 'View reports' },
];

async function bootstrap() {
    console.log('Starting admin permissions seed...\n');
    const app = await NestFactory.createApplicationContext(AppModule);

    const userRepo = app.get<Repository<User>>(getRepositoryToken(User));
    const roleRepo = app.get<Repository<Role>>(getRepositoryToken(Role));
    const permissionRepo = app.get<Repository<Permission>>(getRepositoryToken(Permission));
    const rolePermissionRepo = app.get<Repository<RolePermission>>(getRepositoryToken(RolePermission));
    const userRoleRepo = app.get<Repository<UserRole>>(getRepositoryToken(UserRole));

    // 1. Find or create admin role
    let adminRole = await roleRepo.findOne({ where: { name: 'admin' } });
    if (!adminRole) {
        console.log('Creating admin role...');
        adminRole = roleRepo.create({ name: 'admin', description: 'Client Administrator', isSystemRole: true });
        adminRole = await roleRepo.save(adminRole);
    }
    console.log(`Admin role ID: ${adminRole.id}`);

    // 2. Create all permissions and link to admin role
    for (const perm of ADMIN_PERMISSIONS) {
        let permission = await permissionRepo.findOne({ where: { name: perm.name } });
        if (!permission) {
            console.log(`Creating permission: ${perm.name}`);
            permission = permissionRepo.create(perm);
            permission = await permissionRepo.save(permission);
        }

        // Link permission to admin role
        const existing = await rolePermissionRepo.findOne({
            where: { roleId: adminRole.id, permissionId: permission.id }
        });
        if (!existing) {
            console.log(`Linking ${perm.name} to admin role`);
            const rp = rolePermissionRepo.create({ roleId: adminRole.id, permissionId: permission.id });
            await rolePermissionRepo.save(rp);
        }
    }

    // 3. Find admin users and ensure they have the admin role
    const adminUsers = await userRepo.find({
        where: [
            { email: 'admin@vetraguard.com' },
            { email: 'admin@vetraguard.local' },
        ]
    });

    for (const user of adminUsers) {
        console.log(`\nChecking user: ${user.email} (ID: ${user.id})`);
        const existingRole = await userRoleRepo.findOne({
            where: { userId: user.id, roleId: adminRole.id }
        });
        if (!existingRole) {
            console.log(`  Assigning admin role to user`);
            const ur = userRoleRepo.create({ userId: user.id, roleId: adminRole.id });
            await userRoleRepo.save(ur);
        } else {
            console.log(`  User already has admin role`);
        }
    }

    // 4. Verify everything works
    console.log('\n=== Verification ===');
    const rolePerms = await rolePermissionRepo.find({
        where: { roleId: adminRole.id },
        relations: ['permission']
    });
    console.log(`Admin role has ${rolePerms.length} permissions:`);
    rolePerms.forEach(rp => console.log(`  - ${rp.permission?.name}`));

    await app.close();
    console.log('\nDone!');
}

bootstrap();
