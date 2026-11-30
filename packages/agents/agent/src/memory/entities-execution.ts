import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

/** Durable record of a turn execution; a `running` row with no live lease means the process died. */
@Entity('agent_session_execution')
@Index(['state'])
export class AgentSessionExecutionEntity {
    @PrimaryColumn()
    sessionId!: string;

    @Column()
    ownerId!: string;

    @Column({ default: 'running' })
    state!: string;

    @Column({ type: 'bigint' })
    startedAt!: number;

    @Column({ type: 'bigint' })
    updatedAt!: number;

    @Column({ type: 'text', nullable: true })
    error?: string | null;
}
