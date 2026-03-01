import {
    Entity,
    Column,
    ManyToOne,
    JoinColumn,
    PrimaryColumn,
} from 'typeorm';
import { User } from './user.entity';
import { Role } from './role.entity';

@Entity('user_roles')
export class UserRole {
    @PrimaryColumn({ name: 'user_id', type: 'bigint' })
    userId: string;

    @PrimaryColumn({ name: 'role_id', type: 'bigint' })
    roleId: string;

    @ManyToOne(() => User, (user) => user.userRoles, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user: User;

    @ManyToOne(() => Role, (role) => role.userRoles, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'role_id' })
    role: Role;

    @Column({ name: 'assigned_at', default: () => 'NOW()' })
    assignedAt: Date;

    @Column({ name: 'assigned_by', type: 'bigint', nullable: true })
    assignedBy: string;
}
