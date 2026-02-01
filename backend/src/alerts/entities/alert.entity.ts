import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Client } from '../../clients/entities/client.entity';
import { Sensor } from '../../sensors/entities/sensor.entity';

@Entity('alerts')
export class Alert {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column({ name: 'client_id', type: 'bigint' })
    clientId: string;

    @Column({ name: 'sensor_id', type: 'bigint' })
    sensorId: number;

    @Column({ name: 'signature_id', type: 'bigint', nullable: true })
    signatureId: number | null;

    @Column()
    severity: string;

    @Column({ name: 'current_state' })
    currentState: string;

    @Column()
    title: string;

    @Column({ type: 'text', nullable: true })
    description: string | null;

    @Column({ type: 'jsonb', nullable: true })
    context: any;

    @Column({ name: 'assigned_to', type: 'bigint', nullable: true })
    assignedTo: number | null;

    @Column({ name: 'assigned_at', type: 'timestamp', nullable: true })
    assignedAt: Date | null;

    @Column({ name: 'resolution_notes', type: 'text', nullable: true })
    resolutionNotes: string | null;

    @Column({ name: 'resolved_at', type: 'timestamp', nullable: true })
    resolvedAt: Date | null;

    @Column({ name: 'resolved_by', type: 'bigint', nullable: true })
    resolvedBy: number | null;

    @Column({ name: 'detected_at' })
    detectedAt: Date;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;

    // Relations
    @ManyToOne(() => Client, (client) => client.alerts)
    @JoinColumn({ name: 'client_id' })
    client: Client;

    @ManyToOne(() => Sensor)
    @JoinColumn({ name: 'sensor_id' })
    sensor: Sensor;
}

@Entity('alert_state_transitions')
export class AlertStateTransition {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column({ name: 'alert_id', type: 'bigint' })
    alertId: number;

    @Column({ name: 'from_state', type: 'varchar', nullable: true })
    fromState: string | null;

    @Column({ name: 'to_state' })
    toState: string;

    @Column({ name: 'changed_by', type: 'bigint', nullable: true })
    changedBy: number | null;

    @Column({ name: 'change_reason', type: 'text', nullable: true })
    changeReason: string | null;

    @Column({ name: 'changed_at' })
    changedAt: Date;
}
