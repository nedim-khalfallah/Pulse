import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
} from 'typeorm';

@Entity('pricing_plans')
export class PricingPlan {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column({ unique: true })
    name: string;

    @Column({ type: 'double precision' })
    price: number;

    @Column({ type: 'varchar', length: 50, default: 'mo' })
    interval: string;

    @Column({ type: 'int', default: 10 })
    sensors: number;

    @Column({ type: 'int', default: 5 })
    users: number;

    @Column({ type: 'boolean', default: false })
    ml: boolean;

    @Column({ type: 'boolean', default: true })
    rules: boolean;

    @Column({ name: 'log_visibility_period_days', type: 'int', default: 30 })
    logVisibilityPeriodDays: number;

    @Column({ name: 'cold_storage_enabled', type: 'boolean', default: false })
    coldStorageEnabled: boolean;

    @Column({ name: 'ml_latest_access', type: 'boolean', default: false })
    mlLatestAccess: boolean;

    @Column({ name: 'max_agent_version', type: 'varchar', length: 50, default: 'latest' })
    maxAgentVersion: string;

    @Column({ type: 'varchar', length: 50, default: 'active' })
    status: string;

    @Column({ type: 'varchar', length: 255, nullable: true })
    color: string | null;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;
}
