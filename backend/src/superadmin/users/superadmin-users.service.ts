import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, In } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { UserCredential } from '../../users/entities/user-credential.entity';
import { UserRole } from '../../users/entities/user-role.entity';
import { Role } from '../../users/entities/role.entity';
import { CreateUserDto } from '../../users/dto/create-user.dto';
import { UpdateUserDto } from '../../users/dto/update-user.dto';
import * as bcrypt from 'bcrypt';
import { validatePasswordPolicy } from '../../auth/validators/password-policy';

@Injectable()
export class SuperAdminUsersService {
    constructor(
        @InjectRepository(User)
        private usersRepository: Repository<User>,
        @InjectRepository(UserCredential)
        private credentialsRepository: Repository<UserCredential>,
        @InjectRepository(UserRole)
        private userRolesRepository: Repository<UserRole>,
        @InjectRepository(Role)
        private rolesRepository: Repository<Role>,
    ) { }

    /**
     * Find all users across all clients with optional filters
     */
    async findAll(filters?: { clientId?: string; role?: string; isActive?: boolean }) {
        try {
            const where: any = { deletedAt: IsNull() };

            if (filters?.clientId) {
                where.clientId = filters.clientId;
            }
            if (filters?.isActive !== undefined) {
                where.isActive = filters.isActive;
            }

            const users = await this.usersRepository.find({
                where,
                relations: ['client', 'userRoles', 'userRoles.role'],
                order: { createdAt: 'DESC' },
            });

            // If role filter, fetch user roles and filter
            if (filters?.role) {
                const userIds = users.map(u => u.id);
                // If no users found, return empty
                if (userIds.length === 0) return [];

                const userRoles = await this.userRolesRepository.find({
                    where: { userId: In(userIds) },
                    relations: ['role'],
                });

                const userIdsWithRole = userRoles
                    .filter(ur => ur.role.name === filters.role)
                    .map(ur => ur.userId);

                return users.filter(u => userIdsWithRole.includes(u.id));
            }

            return users;
        } catch (error) {
            console.error('Error in SuperAdminUsersService.findAll:', error);
            throw error;
        }
    }

    /**
     * Find one user with all related data
     */
    async findOneWithDetails(id: number) {
        const user = await this.usersRepository.findOne({
            where: { id: id.toString(), deletedAt: IsNull() },
            relations: ['client'],
        });

        if (!user) {
            throw new NotFoundException(`User with ID ${id} not found`);
        }

        const roles = await this.userRolesRepository.find({
            where: { userId: user.id },
            relations: ['role'],
        });

        const credentials = await this.credentialsRepository.findOne({
            where: { userId: user.id },
        });

        return {
            ...user,
            roles: roles.map(r => r.role),
            mustChangePassword: credentials?.mustChangePassword,
            lastPasswordChange: credentials?.passwordChangedAt,
        };
    }

    /**
     * Create user for any client
     */
    async create(createUserDto: CreateUserDto & { clientId: string; password?: string }) {
        try {
            const user = this.usersRepository.create({
                clientId: createUserDto.clientId,
                email: createUserDto.email,
                fullName: createUserDto.fullName,
                isActive: true,
            });

            const savedUser = await this.usersRepository.save(user);

            // Create credentials — password is required
            if (!createUserDto.password || createUserDto.password.trim() === '') {
                // Rollback user creation
                await this.usersRepository.remove(savedUser);
                throw new BadRequestException('Password is required when creating a user');
            }

            // Validate password policy
            validatePasswordPolicy(createUserDto.password);

            const hashedPassword = await bcrypt.hash(createUserDto.password, 10);
            const credential = this.credentialsRepository.create({
                userId: savedUser.id,
                passwordHash: hashedPassword,
                passwordChangedAt: new Date(),
                mustChangePassword: createUserDto.mustChangePassword ?? false,
            });
            await this.credentialsRepository.save(credential);

            // Assign role (either custom roleId or default admin role)
            let selectedRoleId = createUserDto.roleId;
            if (!selectedRoleId) {
                const defaultRole = await this.rolesRepository.findOne({ where: { name: 'admin' } });
                selectedRoleId = defaultRole?.id;
            }
            if (selectedRoleId) {
                const userRole = this.userRolesRepository.create({
                    userId: savedUser.id,
                    roleId: selectedRoleId,
                });
                await this.userRolesRepository.save(userRole);
            }

            return savedUser;
        } catch (error) {
            // Handle duplicate email constraint violation
            if (error.code === '23505' && error.constraint === 'users_email_key') {
                throw new ConflictException(`User with email ${createUserDto.email} already exists`);
            }
            throw error;
        }
    }

    /**
     * Update any user
     */
    async update(id: number, updateUserDto: UpdateUserDto) {
        const user = await this.usersRepository.findOne({
            where: { id: id.toString(), deletedAt: IsNull() },
        });

        if (!user) {
            throw new NotFoundException(`User with ID ${id} not found`);
        }

        const { roleId, mustChangePassword, ...userData } = updateUserDto;

        if (roleId) {
            // Delete existing roles
            await this.userRolesRepository.delete({ userId: user.id });
            const userRole = this.userRolesRepository.create({
                userId: user.id,
                roleId,
            });
            await this.userRolesRepository.save(userRole);
        }

        if (mustChangePassword !== undefined) {
            let credentials = await this.credentialsRepository.findOne({
                where: { userId: user.id },
            });
            if (credentials) {
                credentials.mustChangePassword = mustChangePassword;
                await this.credentialsRepository.save(credentials);
            }
        }

        this.usersRepository.merge(user, userData);
        return this.usersRepository.save(user);
    }

    /**
     * Soft delete user
     */
    async remove(id: number) {
        const user = await this.usersRepository.findOne({
            where: { id: id.toString(), deletedAt: IsNull() },
        });

        if (!user) {
            throw new NotFoundException(`User with ID ${id} not found`);
        }

        user.deletedAt = new Date();
        await this.usersRepository.save(user);
        return { message: 'User deleted successfully' };
    }

    /**
     * Reset user password
     */
    async resetPassword(id: number, newPassword: string, mustChangePassword?: boolean) {
        const user = await this.usersRepository.findOne({
            where: { id: id.toString(), deletedAt: IsNull() },
        });

        if (!user) {
            throw new NotFoundException(`User with ID ${id} not found`);
        }

        let credentials = await this.credentialsRepository.findOne({
            where: { userId: user.id },
        });

        const hashedPassword = await bcrypt.hash(newPassword, 10);

        if (!credentials) {
            // User was created without a password — create credential now
            credentials = this.credentialsRepository.create({
                userId: user.id,
                passwordHash: hashedPassword,
                passwordChangedAt: new Date(),
                mustChangePassword: mustChangePassword ?? false,
            });
        } else {
            credentials.passwordHash = hashedPassword;
            credentials.passwordChangedAt = new Date();
            credentials.mustChangePassword = mustChangePassword ?? false;
        }

        await this.credentialsRepository.save(credentials);
        return { message: 'Password reset successfully' };
    }

    /**
     * Set user active status
     */
    async setActiveStatus(id: number, isActive: boolean) {
        const user = await this.usersRepository.findOne({
            where: { id: id.toString(), deletedAt: IsNull() },
        });

        if (!user) {
            throw new NotFoundException(`User with ID ${id} not found`);
        }

        user.isActive = isActive;
        await this.usersRepository.save(user);
        return { message: `User ${isActive ? 'activated' : 'deactivated'} successfully` };
    }
}
