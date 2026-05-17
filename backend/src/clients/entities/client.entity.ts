import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    DeleteDateColumn,
    OneToMany,
    ManyToOne,
    JoinColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Sensor } from '../../sensors/entities/sensor.entity';
import { Alert } from '../../alerts/entities/alert.entity';
import { PricingPlan } from '../../superadmin/finance/entities/pricing-plan.entity';

@Entity('clients')
export class Client {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: string;

    @Column({ unique: true })
    name: string;

    @Column({ unique: true })
    slug: string;

    @Column({ name: 'is_active', default: true })
    isActive: boolean;

    @Column({ name: 'contact_email', type: 'varchar', nullable: true })
    contactEmail: string | null;

    @Column({ name: 'contact_phone', type: 'varchar', nullable: true })
    contactPhone: string | null;

    @Column({ type: 'text', nullable: true })
    address: string | null;

    @Column({ type: 'jsonb', nullable: true })
    settings: Record<string, any> | null;

    @Column({ name: 'logo_url', type: 'varchar', nullable: true })
    logoUrl: string | null;

    @Column({ name: 'add_ons', type: 'jsonb', nullable: true })
    addOns: string[] | null;

    // Subscription & Licensing
    @Column({ name: 'subscription_plan', type: 'varchar', default: 'basic' })
    subscriptionPlan: string;

    @Column({ name: 'subscription_status', type: 'varchar', default: 'active' })
    subscriptionStatus: string;

    @Column({ name: 'pricing_plan_id', type: 'bigint', nullable: true })
    pricingPlanId: string | null;

    @ManyToOne(() => PricingPlan, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'pricing_plan_id' })
    pricingPlan: PricingPlan | null;

    @Column({ name: 'subscription_interval', type: 'varchar', default: 'mo' })
    subscriptionInterval: string;

    @Column({ name: 'custom_plan_overrides', type: 'jsonb', nullable: true })
    customPlanOverrides: Record<string, any> | null;

    @Column({ name: 'discount_amount', type: 'double precision', default: 0 })
    discountAmount: number;

    @Column({ name: 'discount_type', type: 'varchar', default: 'fixed' })
    discountType: string;

    @Column({ name: 'max_users', type: 'int', default: 5 })
    maxUsers: number;

    @Column({ name: 'max_sensors', type: 'int', default: 10 })
    maxSensors: number;

    @Column({ name: 'activated_at', type: 'timestamp', default: () => 'NOW()' })
    activatedAt: Date;

    @Column({ name: 'expires_at', type: 'timestamp', nullable: true })
    expiresAt: Date | null;

    // Telemetry Storage Settings
    @Column({ name: 'store_telemetry_events', type: 'boolean', default: false })
    storeTelemetryEvents: boolean;

    @Column({ name: 'telemetry_retention_days', type: 'int', default: 30 })
    telemetryRetentionDays: number;

    // API Key for Sensor Auto-Registration
    @Column({ name: 'api_key', type: 'varchar', nullable: true, unique: true })
    apiKey: string | null;

    @DeleteDateColumn({ name: 'deleted_at', nullable: true })
    deletedAt: Date | null;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;

    // Relations
    @OneToMany(() => User, (user) => user.client)
    users: User[];

    @OneToMany(() => Sensor, (sensor) => sensor.client)
    sensors: Sensor[];

    @OneToMany(() => Alert, (alert) => alert.client)
    alerts: Alert[];
}
