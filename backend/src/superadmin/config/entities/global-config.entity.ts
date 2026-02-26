import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
} from 'typeorm';

@Entity('global_config')
export class GlobalConfig {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: number;

    @Column({ unique: true })
    key: string;

    @Column({ type: 'jsonb' })
    value: Record<string, any>;

    @Column({ type: 'text', nullable: true })
    description: string | null;

    @Column({ name: 'updated_by', type: 'bigint', nullable: true })
    updatedBy: number | null;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;
}
