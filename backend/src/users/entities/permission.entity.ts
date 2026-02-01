import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    OneToMany,
    Unique,
} from 'typeorm';
import { RolePermission } from './role-permission.entity';

@Entity('permissions')
@Unique(['resource', 'action'])
export class Permission {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: string;

    @Column({ unique: true, nullable: true })
    name: string;

    @Column({ nullable: true, type: 'text' })
    description: string;

    @Column({ length: 50 })
    resource: string;

    @Column({ length: 50 })
    action: string;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @OneToMany(() => RolePermission, (rolePermission) => rolePermission.permission)
    rolePermissions: RolePermission[];
}
