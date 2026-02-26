import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';

export enum ReportType {
    SYSTEM_HEALTH = 'system_health',
    ALERTS_SUMMARY = 'alerts_summary',
    SENSOR_STATUS = 'sensor_status',
    CLIENT_ACTIVITY = 'client_activity',
    CUSTOM = 'custom'
}

export enum ReportFormat {
    PDF = 'pdf',
    CSV = 'csv',
    JSON = 'json',
    HTML = 'html'
}

export enum ReportStatus {
    PENDING = 'pending',
    GENERATING = 'generating',
    COMPLETED = 'completed',
    FAILED = 'failed'
}

@Entity('reports')
export class Report {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column()
    name: string;

    @Column({ type: 'enum', enum: ReportType })
    type: ReportType;

    @Column({ type: 'enum', enum: ReportFormat })
    format: ReportFormat;

    @Column({ type: 'enum', enum: ReportStatus, default: ReportStatus.PENDING })
    status: ReportStatus;

    @Column({ type: 'jsonb', nullable: true })
    parameters: Record<string, any> | null;

    @Column({ name: 'file_path', type: 'varchar', length: 500, nullable: true })
    filePath: string | null;

    @Column({ name: 'file_size_bytes', type: 'bigint', nullable: true })
    fileSizeBytes: number | null;

    @Column({ name: 'generated_at', type: 'timestamp', nullable: true })
    generatedAt: Date | null;

    @Column({ name: 'error_message', type: 'text', nullable: true })
    errorMessage: string | null;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @Column({ name: 'requested_by', type: 'bigint', nullable: true })
    requestedBy: number | null;

    @ManyToOne(() => User, { nullable: true })
    @JoinColumn({ name: 'requested_by' })
    requester: User;
}
