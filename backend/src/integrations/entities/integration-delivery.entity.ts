import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { Integration } from './integration.entity';
import { Alert } from '../../alerts/entities/alert.entity';

@Entity('integration_deliveries')
export class IntegrationDelivery {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column({ name: 'integration_id', type: 'bigint' })
    integrationId: number;

    @Column({ name: 'alert_id', type: 'bigint', nullable: true })
    alertId: number | null;

    @Column({ name: 'event_type' })
    eventType: string;

    @Column()
    success: boolean;

    @Column({ name: 'status_code', type: 'int', nullable: true })
    statusCode: number | null;

    @Column({ name: 'response_body', type: 'text', nullable: true })
    responseBody: string | null;

    @Column({ name: 'error_message', type: 'text', nullable: true })
    errorMessage: string | null;

    @Column({ type: 'jsonb' })
    payload: Record<string, any>;

    @CreateDateColumn({ name: 'delivered_at' })
    deliveredAt: Date;

    @Column({ name: 'response_duration_ms', type: 'int', nullable: true })
    responseDurationMs: number | null;

    @ManyToOne(() => Integration)
    @JoinColumn({ name: 'integration_id' })
    integration: Integration;

    @ManyToOne(() => Alert, { nullable: true })
    @JoinColumn({ name: 'alert_id' })
    alert: Alert;
}
