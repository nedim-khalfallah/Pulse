import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { Client } from '../../clients/entities/client.entity';
import { User } from '../../users/entities/user.entity';

@Entity('audit_logs')
export class AuditLog {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({ name: 'client_id' })
    clientId: number;

    @Column({ name: 'user_id', nullable: true })
    userId: number;

    @Column({ type: 'varchar', length: 255 })
    username: string;

    @Column({ type: 'varchar', length: 100 })
    action: string;

    @Column({ type: 'varchar', length: 50, name: 'resource_type', nullable: true })
    resourceType: string;

    @Column({ type: 'bigint', name: 'resource_id', nullable: true })
    resourceId: number;

    @Column({ type: 'inet', name: 'ip_address', nullable: true })
    ipAddress: string;

    @Column({ type: 'text', name: 'user_agent', nullable: true })
    userAgent: string;

    @Column({ type: 'jsonb', nullable: true })
    changes: Record<string, any>;

    @Column({ type: 'boolean', default: true })
    success: boolean;

    @Column({ type: 'text', name: 'error_message', nullable: true })
    errorMessage: string;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @ManyToOne(() => Client)
    @JoinColumn({ name: 'client_id' })
    client: Client;

    @ManyToOne(() => User)
    @JoinColumn({ name: 'user_id' })
    user: User;
}
