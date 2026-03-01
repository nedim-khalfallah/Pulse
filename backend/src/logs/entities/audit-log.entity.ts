import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { Client } from '../../clients/entities/client.entity';
import { User } from '../../users/entities/user.entity';

@Entity('audit_logs')
export class AuditLog {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({ name: 'client_id', nullable: true })
    clientId: number;

    @Column({ name: 'user_id', nullable: true })
    userId: number;

    @Column({ type: 'varchar', length: 100 })
    action: string;

    @Column({ type: 'varchar', length: 100, nullable: true })
    resource: string;

    @Column({ type: 'varchar', length: 10 })
    method: string;

    @Column({ type: 'varchar', length: 500 })
    path: string;

    @Column({ name: 'status_code', type: 'int' })
    statusCode: number;

    @Column({ type: 'inet', name: 'ip_address', nullable: true })
    ipAddress: string;

    @Column({ type: 'text', name: 'user_agent', nullable: true })
    userAgent: string;

    @Column({ type: 'text', name: 'request_body', nullable: true })
    requestBody: string;

    @Column({ type: 'text', name: 'query_params', nullable: true })
    queryParams: string;

    @Column({ type: 'varchar', length: 20 })
    result: string;

    @Column({ type: 'text', name: 'error_message', nullable: true })
    errorMessage: string;

    @Column({ type: 'int', nullable: true })
    duration: number;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @ManyToOne(() => Client, { nullable: true })
    @JoinColumn({ name: 'client_id' })
    client: Client;

    @ManyToOne(() => User, { nullable: true })
    @JoinColumn({ name: 'user_id' })
    user: User;
}
