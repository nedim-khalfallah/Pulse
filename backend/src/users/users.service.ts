import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { User } from './entities/user.entity';
import { UserCredential } from './entities/user-credential.entity';
import { UserRole } from './entities/user-role.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
    constructor(
        @InjectRepository(User)
        private usersRepository: Repository<User>,
        @InjectRepository(UserCredential)
        private credentialsRepository: Repository<UserCredential>,
        @InjectRepository(UserRole)
        private userRolesRepository: Repository<UserRole>,
    ) { }

    async create(clientId: string, createUserDto: CreateUserDto): Promise<User> {
        const user = this.usersRepository.create({
            clientId,
            email: createUserDto.email,
            fullName: createUserDto.fullName,
            isActive: true,
        });
        return this.usersRepository.save(user);
    }

    async findAll(clientId: string): Promise<User[]> {
        return this.usersRepository.find({
            where: { clientId, deletedAt: IsNull() },
            order: { createdAt: 'DESC' },
        });
    }

    async findOne(id: number): Promise<User> {
        const user = await this.usersRepository.findOne({
            where: { id: id.toString(), deletedAt: IsNull() },
        });
        if (!user) {
            throw new NotFoundException(`User with ID ${id} not found`);
        }
        return user;
    }

    /**
     * Find user with client relation loaded
     */
    async findOneWithClient(id: number): Promise<User> {
        const user = await this.usersRepository.findOne({
            where: { id: id.toString(), deletedAt: IsNull() },
            relations: ['client'],
        });
        if (!user) {
            throw new NotFoundException(`User with ID ${id} not found`);
        }
        return user;
    }

    /**
     * Find user with roles loaded
     */
    async findByIdWithRoles(id: number): Promise<User> {
        const user = await this.usersRepository.findOne({
            where: { id: id.toString(), deletedAt: IsNull() },
            relations: ['userRoles', 'userRoles.role'],
        });
        if (!user) {
            throw new NotFoundException(`User with ID ${id} not found`);
        }
        return user;
    }

    /**
     * Find user with full roles and permissions loaded for RBAC
     * Returns user object with flattened roles and permissions arrays
     */
    async findByIdWithRolesAndPermissions(id: number): Promise<{
        user: User;
        roles: string[];
        permissions: string[];
    }> {
        const user = await this.usersRepository.findOne({
            where: { id: id.toString(), deletedAt: IsNull() },
            relations: [
                'userRoles',
                'userRoles.role',
                'userRoles.role.rolePermissions',
                'userRoles.role.rolePermissions.permission',
            ],
        });

        if (!user) {
            throw new NotFoundException(`User with ID ${id} not found`);
        }

        // Extract flat list of role names
        const roles = user.userRoles
            ?.map((ur) => ur.role?.name)
            .filter((name): name is string => !!name) || [];

        // Extract flat list of permission strings (resource.action format)
        const permissions = new Set<string>();
        user.userRoles?.forEach((ur) => {
            ur.role?.rolePermissions?.forEach((rp) => {
                if (rp.permission) {
                    // Use the name if available, otherwise construct from resource.action
                    const permName = rp.permission.name ||
                        `${rp.permission.resource}.${rp.permission.action}`;
                    permissions.add(permName);
                }
            });
        });

        return {
            user,
            roles,
            permissions: Array.from(permissions),
        };
    }

    async update(id: number, updateUserDto: UpdateUserDto): Promise<User> {
        const user = await this.findOne(id);
        this.usersRepository.merge(user, updateUserDto);
        return this.usersRepository.save(user);
    }

    async remove(id: number): Promise<void> {
        const user = await this.findOne(id);
        user.deletedAt = new Date();
        await this.usersRepository.save(user);
    }

    async findByEmail(email: string): Promise<User | null> {
        return this.usersRepository.findOne({
            where: { email, deletedAt: IsNull() },
        });
    }

    /**
     * Find user by email with client relation loaded (for login)
     */
    async findByEmailWithClient(email: string): Promise<User | null> {
        return this.usersRepository.findOne({
            where: { email, deletedAt: IsNull() },
            relations: ['client'],
        });
    }

    async getUserWithCredentials(userId: number) {
        const user = await this.usersRepository.findOne({ where: { id: userId.toString() } });
        const credentials = await this.credentialsRepository.findOne({
            where: { userId: userId.toString() },
        });
        return { user, credentials };
    }

    async getUserRoles(userId: number) {
        return this.userRolesRepository.find({ where: { userId: userId.toString() } });
    }

    async updateCredentials(credentials: UserCredential): Promise<UserCredential> {
        return this.credentialsRepository.save(credentials);
    }
}

