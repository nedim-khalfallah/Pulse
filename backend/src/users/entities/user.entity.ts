import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    OneToMany,
    OneToOne,
    DeleteDateColumn,
    ManyToOne,
    JoinColumn,
} from 'typeorm';
import { UserCredential } from './user-credential.entity';
import { UserRole } from './user-role.entity';
import { Session } from './session.entity';
import { Client } from '../../clients/entities/client.entity';

@Entity('users')
export class User {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: string;

    @Column({ name: 'client_id', type: 'bigint' })
    clientId: string;

    @Column({ unique: true })
    email: string;

    @Column({ name: 'full_name' })
    fullName: string;

    @Column({ name: 'is_active', default: true })
    isActive: boolean;

    @DeleteDateColumn({ name: 'deleted_at', nullable: true })
    deletedAt: Date;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;

    // Relations
    @ManyToOne(() => Client, (client) => client.users)
    @JoinColumn({ name: 'client_id' })
    client: Client;

    @OneToOne(() => UserCredential, (credential) => credential.user)
    credential: UserCredential;

    @OneToMany(() => UserRole, (userRole) => userRole.user)
    userRoles: UserRole[];

    @OneToMany(() => Session, (session) => session.user)
    sessions: Session[];
}

