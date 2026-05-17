import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('detection_signatures')
export class DetectionSignature {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column({ name: 'signature_name', unique: true })
    signatureName: string;

    @Column({ name: 'signature_version' })
    signatureVersion: string;

    @Column()
    severity: string;

    @Column()
    category: string;

    @Column({ name: 'rule_definition', type: 'text' })
    ruleDefinition: string;

    @Column({ name: 'rule_format', default: 'yaml' })
    ruleFormat: string;

    @Column({ type: 'text', nullable: true })
    description: string;

    @Column({ name: 'mitre_attack_ids', type: 'text', array: true, nullable: true })
    mitreAttackIds: string[];

    @Column({ name: 'is_enabled', default: true })
    isEnabled: boolean;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;

    @Column({ name: 'created_by', type: 'bigint', nullable: true })
    createdBy: number;

    @Column({ name: 'updated_by', type: 'bigint', nullable: true })
    updatedBy: number;

    // ── Sigma review workflow ──────────────────────────────────────────────
    @Column({
        name: 'review_status',
        type: 'enum',
        enum: ['pending', 'approved', 'rejected'],
        default: 'approved',
    })
    reviewStatus: 'pending' | 'approved' | 'rejected';

    @Column({ name: 'sigma_id', type: 'varchar', length: 255, nullable: true, unique: true })
    sigmaId: string;

    @Column({ name: 'sigma_source', type: 'text', nullable: true })
    sigmaSource: string;

    @Column({ name: 'reviewed_by', type: 'bigint', nullable: true })
    reviewedBy: number;

    @Column({ name: 'reviewed_at', type: 'timestamp', nullable: true })
    reviewedAt: Date;
}
