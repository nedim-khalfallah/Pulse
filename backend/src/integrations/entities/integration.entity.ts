import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';

export enum IntegrationType {
    WEBHOOK = 'webhook',
    SLACK = 'slack',
    MICROSOFT_TEAMS = 'microsoft_teams',
    PAGERDUTY = 'pagerduty',
    EMAIL = 'email'
}

export enum IntegrationStatus {
    ACTIVE = 'active',
    INACTIVE = 'inactive',
    ERROR = 'error'
}

@Entity('integrations')
export class Integration {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column()
    name: string;

    @Column({ type: 'text', nullable: true })
    description: string | null;

    @Column({ type: 'enum', enum: IntegrationType })
    type: IntegrationType;

    @Column({ type: 'jsonb' })
    config: Record<string, any>;

    @Column({ name: 'event_filters', type: 'jsonb', nullable: true })
    eventFilters: Record<string, any> | null;

    @Column({ type: 'enum', enum: IntegrationStatus, default: IntegrationStatus.ACTIVE })
    status: IntegrationStatus;

    @Column({ name: 'is_enabled', default: true })
    isEnabled: boolean;

    @Column({ name: 'last_triggered_at', type: 'timestamp', nullable: true })
    lastTriggeredAt: Date | null;

    @Column({ name: 'last_success_at', type: 'timestamp', nullable: true })
    lastSuccessAt: Date | null;

    @Column({ name: 'last_error_at', type: 'timestamp', nullable: true })
    lastErrorAt: Date | null;

    @Column({ name: 'last_error_message', type: 'text', nullable: true })
    lastErrorMessage: string | null;

    @Column({ name: 'success_count', type: 'bigint', default: 0 })
    successCount: number;

    @Column({ name: 'failure_count', type: 'bigint', default: 0 })
    failureCount: number;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;

    @Column({ name: 'created_by', type: 'bigint', nullable: true })
    createdBy: number | null;

    @ManyToOne(() => User, { nullable: true })
    @JoinColumn({ name: 'created_by' })
    creator: User;
}
