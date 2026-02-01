import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, OneToOne, JoinColumn } from 'typeorm';
import { Sensor } from './sensor.entity';

@Entity('sensor_metadata')
export class SensorMetadata {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column({ name: 'sensor_id', type: 'bigint', unique: true })
    sensorId: number;

    @Column({ type: 'jsonb' })
    metadata: any;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;

    @OneToOne(() => Sensor, (sensor) => sensor.metadata)
    @JoinColumn({ name: 'sensor_id' })
    sensor: Sensor;
}
