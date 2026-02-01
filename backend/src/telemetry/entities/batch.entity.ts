import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, OneToMany } from 'typeorm';

@Entity('telemetry_batches')
export class TelemetryBatch {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column({ name: 'sensor_id', type: 'bigint' })
    sensorId: number;

    @Column({ name: 'batch_sequence', type: 'bigint' })
    batchSequence: number;

    @Column({ name: 'event_count' })
    eventCount: number;

    @Column({ name: 'compression_type', default: 'zstd' })
    compressionType: string;

    @Column({ name: 'compressed_size' })
    compressedSize: number;

    @Column({ name: 'uncompressed_size' })
    uncompressedSize: number;

    @Column({ name: 'received_at', default: () => 'NOW()' })
    receivedAt: Date;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;
}
