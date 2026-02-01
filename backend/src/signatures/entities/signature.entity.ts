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
}
