import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, OneToOne, DeleteDateColumn } from 'typeorm';
import { Client } from '../../clients/entities/client.entity';
import { SensorMetadata } from './sensor-metadata.entity';

@Entity('sensors')
export class Sensor {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column({ name: 'client_id', type: 'bigint' })
    clientId: string;

    @Column({ name: 'serial_number', unique: true })
    serialNumber: string;

    @Column()
    hostname: string;

    @Column({ name: 'sensor_type' })
    sensorType: string;

    @Column()
    status: string;

    @Column({ name: 'software_version', type: 'varchar', nullable: true })
    softwareVersion: string | null;

    /** Version of the running Pulse unified agent binary (set via MQTT heartbeat). */
    @Column({ name: 'agent_version', type: 'varchar', length: 20, nullable: true })
    agentVersion: string | null;

    @Column({ name: 'ip_address', type: 'inet', nullable: true })
    ipAddress: string | null;

    @Column({ name: 'mac_address', type: 'macaddr', nullable: true })
    macAddress: string | null;

    @Column({ name: 'last_seen_at', nullable: true })
    lastSeenAt: Date;

    @Column({ name: 'last_heartbeat_at', nullable: true })
    lastHeartbeatAt: Date;

    @Column({ name: 'suspended_at', type: 'timestamp', nullable: true })
    suspendedAt: Date | null;

    @Column({ name: 'suspension_reason', type: 'varchar', length: 100, nullable: true })
    suspensionReason: string | null;

    @DeleteDateColumn({ name: 'deleted_at', nullable: true })
    deletedAt: Date;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;

    @Column({ name: 'endpoint_profile', type: 'varchar', length: 50, default: 'standard' })
    endpointProfile: string;

    @Column({ type: 'jsonb', nullable: true })
    settings: any;

    @Column({ name: 'config_overrides', type: 'jsonb', default: {} })
    configOverrides: any;

    @Column({ name: 'proposed_config', type: 'jsonb', nullable: true })
    proposedConfig: any | null;

    // Relations
    @ManyToOne(() => Client, (client) => client.sensors)
    @JoinColumn({ name: 'client_id' })
    client: Client;

    @OneToOne(() => SensorMetadata, (metadata) => metadata.sensor)
    metadata: SensorMetadata;
}

