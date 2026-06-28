import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Client } from '../../clients/entities/client.entity';

@Entity('health_score_history')
export class HealthScoreHistory {
    @PrimaryGeneratedColumn('increment')
    id: number;

    @Column({ name: 'client_id', type: 'integer' })
    clientId: number;

    @Column({ type: 'integer' })
    score: number;

    @Column({ type: 'jsonb' })
    pillars: {
        agentCoverage: { score: number; text: string; action: string };
        alertBacklog: { score: number; text: string; action: string };
        threatIntelHealth: { score: number; text: string; action: string };
        accessHygiene: { score: number; text: string; action: string };
        policyCompliance: { score: number; text: string; action: string };
    };

    @CreateDateColumn({ name: 'recorded_at', type: 'timestamp with time zone' })
    recordedAt: Date;

    @ManyToOne(() => Client, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'client_id' })
    client: Client;
}
