import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('client_exclusions')
export class ClientExclusion {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column({ name: 'client_id', type: 'bigint', nullable: true })
    clientId: number | null;

    @Column({ name: 'sensor_id', type: 'bigint', nullable: true })
    sensorId: number | null;

    @Column()
    name: string;

    @Column({ type: 'text', nullable: true })
    description: string;

    @Column({ name: 'rule_id', type: 'varchar', length: 100, nullable: true })
    ruleId: string | null;

    @Column({ name: 'ml_class', type: 'varchar', length: 100, nullable: true })
    mlClass: string | null;

    @Column({ type: 'jsonb' })
    conditions: any;

    @Column({ default: 'manual' })
    source: string;

    @Column({ name: 'shadow_until', type: 'timestamp', nullable: true })
    shadowUntil: Date | null;

    @Column({ name: 'auto_approved', default: false })
    autoApproved: boolean;

    @Column({ name: 'review_notes', type: 'text', nullable: true })
    reviewNotes: string | null;

    @Column({ name: 'reviewed_by', type: 'bigint', nullable: true })
    reviewedBy: number | null;

    @Column({ name: 'reviewed_at', type: 'timestamp', nullable: true })
    reviewedAt: Date | null;

    @Column({ name: 'hit_count', type: 'bigint', default: 0 })
    hitCount: number;

    @Column({ name: 'last_hit_at', type: 'timestamp', nullable: true })
    lastHitAt: Date | null;

    @Column({ name: 'last_reviewed_at', type: 'timestamp', nullable: true })
    lastReviewedAt: Date | null;

    @Column({ name: 'revalidate_after', type: 'timestamp', nullable: true })
    revalidateAfter: Date | null;

    @Column({ name: 'expires_at', type: 'timestamp', nullable: true })
    expiresAt: Date | null;

    @Column({ name: 'is_enabled', default: true })
    isEnabled: boolean;

    @Column({ name: 'created_by', type: 'bigint', nullable: true })
    createdBy: number | null;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;
}
