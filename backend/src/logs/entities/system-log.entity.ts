import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { Client } from '../../clients/entities/client.entity';
import { User } from '../../users/entities/user.entity';

@Entity('system_logs')
export class SystemLog {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({ name: 'client_id' })
    clientId: number;

    @Column({ type: 'varchar', length: 20 })
    level: string;

    @Column({ type: 'varchar', length: 100 })
    component: string;

    @Column({ type: 'text' })
    message: string;

    @Column({ type: 'jsonb', nullable: true })
    context: Record<string, any>;

    @Column({ type: 'text', name: 'stack_trace', nullable: true })
    stackTrace: string;

    @Column({ type: 'varchar', length: 50, name: 'error_code', nullable: true })
    errorCode: string;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @ManyToOne(() => Client)
    @JoinColumn({ name: 'client_id' })
    client: Client;
}
