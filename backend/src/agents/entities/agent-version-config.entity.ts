import { Entity, PrimaryColumn, Column, UpdateDateColumn } from 'typeorm';

/**
 * Stores the current published agent version and its download metadata.
 * Only one "current" row is expected (id = 'current').
 */
@Entity('agent_version_config')
export class AgentVersionConfig {
    @PrimaryColumn({ type: 'varchar', length: 32 })
    id: string; // always 'current'

    @Column({ name: 'latest_version', type: 'varchar', length: 20 })
    latestVersion: string;

    /**
     * Internal storage path (S3 key / bucket path).
     * Signed URLs are generated on-demand — this is never returned to clients.
     */
    @Column({ name: 'storage_path', type: 'varchar' })
    storagePath: string;

    /** SHA-256 hex digest of the binary, prefixed "sha256:" */
    @Column({ type: 'varchar', length: 80 })
    checksum: string;

    /**
     * Human-readable changelog shown in the dashboard UPDATE badge tooltip.
     * Markdown is supported and rendered in the dashboard.
     */
    @Column({ name: 'release_notes', type: 'text', nullable: true })
    releaseNotes: string | null;

    /**
     * If true, agents must update immediately regardless of plan version caps.
     * Use for security patches.
     */
    @Column({ name: 'is_mandatory', type: 'boolean', default: false })
    isMandatory: boolean;

    /**
     * Minimum allowed agent version. Agents below this semver are forced to
     * update even if is_mandatory is false. Null means no minimum enforced.
     */
    @Column({ name: 'min_version', type: 'varchar', length: 20, nullable: true })
    minVersion: string | null;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;
}
