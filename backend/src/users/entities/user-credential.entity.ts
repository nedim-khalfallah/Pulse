import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    OneToOne,
    JoinColumn,
} from 'typeorm';
import { Exclude } from 'class-transformer';
import { User } from './user.entity';

@Entity('user_credentials')
export class UserCredential {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    id: string;

    @Column({ name: 'user_id', type: 'bigint' })
    userId: string;

    @OneToOne(() => User, (user) => user.credential, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user: User;

    @Column({ name: 'password_hash', nullable: true })
    @Exclude()
    passwordHash: string;

    @Column({ name: 'password_changed_at', default: () => 'NOW()' })
    passwordChangedAt: Date;

    @Column({ name: 'must_change_password', default: false })
    mustChangePassword: boolean;

    @Column({ name: 'failed_login_attempts', default: 0 })
    failedLoginAttempts: number;

    @Column({ name: 'locked_until', nullable: true })
    lockedUntil: Date;

    @Column({ name: 'reset_password_token', type: 'varchar', nullable: true })
    resetPasswordToken: string | null;

    @Column({ name: 'reset_password_expires_at', type: 'timestamp', nullable: true })
    resetPasswordExpiresAt: Date | null;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;
}
