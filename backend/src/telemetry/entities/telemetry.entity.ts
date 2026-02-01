import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Sensor } from '../../sensors/entities/sensor.entity';

@Entity('telemetry_events')
export class TelemetryEvent {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column({ name: 'batch_id', type: 'bigint' })
    batchId: number;

    @Column({ name: 'sensor_id', type: 'bigint' })
    sensorId: number;

    @Column({ name: 'event_type' })
    eventType: string;

    @Column({ type: 'jsonb' })
    payload: any;

    @Column({ name: 'event_timestamp' })
    eventTimestamp: Date;

    @Column({ name: 'received_at' })
    receivedAt: Date;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    // Relations
    @ManyToOne(() => Sensor)
    @JoinColumn({ name: 'sensor_id' })
    sensor: Sensor;
}
