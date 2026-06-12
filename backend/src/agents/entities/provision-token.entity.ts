import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    ManyToOne,
    JoinColumn,
} from 'typeorm';
import { Client } from '../../clients/entities/client.entity';

@Entity('provision_tokens')
export class ProvisionToken {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    /**
     * SHA-256 hash of the plaintext token — never store plaintext.
     */
    @Column({ name: 'token_hash', type: 'varchar', length: 64, unique: true })
    tokenHash: string;

    @Column({ name: 'client_id', type: 'bigint' })
    clientId: string;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @Column({ name: 'expires_at', type: 'timestamp' })
    expiresAt: Date;

    /** NULL = not yet used */
    @Column({ name: 'used_at', type: 'timestamp', nullable: true })
    usedAt: Date | null;

    /** NULL = not yet used */
    @Column({ name: 'used_by_agent_id', type: 'uuid', nullable: true })
    usedByAgentId: string | null;

    @Column({ name: 'revoked', type: 'boolean', default: false })
    revoked: boolean;

    // Relations
    @ManyToOne(() => Client)
    @JoinColumn({ name: 'client_id' })
    client: Client;
}
