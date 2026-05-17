import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
} from 'typeorm';

@Entity('addons')
export class Addon {
    @PrimaryGeneratedColumn('increment')
    id: number;

    @Column({ unique: true })
    key: string;

    @Column()
    name: string;

    @Column({ type: 'double precision' })
    price: number;

    @Column({ type: 'varchar', length: 50, default: 'mo' })
    interval: string;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;
}
