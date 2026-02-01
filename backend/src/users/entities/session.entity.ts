import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    ManyToOne,
    JoinColumn,
} from 'typeorm';
import { User } from './user.entity';

@Entity('sessions')
export class Session {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: string;

    @Column({ name: 'user_id', type: 'bigint' })
    userId: string;

    @ManyToOne(() => User, (user) => user.sessions, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user: User;

    @Column({ name: 'session_token', type: 'uuid', generated: 'uuid' })
    sessionToken: string;

    @Column({ name: 'ip_address', type: 'inet', nullable: true })
    ipAddress: string;

    @Column({ name: 'user_agent', type: 'text', nullable: true })
    userAgent: string;

    @Column({ name: 'expires_at' })
    expiresAt: Date;

    @Column({ name: 'last_activity_at', default: () => 'NOW()' })
    lastActivityAt: Date;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;
}
