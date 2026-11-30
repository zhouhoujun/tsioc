import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Append-only durable session event; projections read these by session and sequence. */
@Entity('agent_session_event')
@Index(['sessionId', 'id'])
export class AgentSessionEventEntity {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column()
    sessionId!: string;

    @Column()
    type!: string;

    @Column({ type: 'simple-json' })
    payload!: Record<string, any>;

    @Column({ type: 'bigint' })
    createdAt!: number;
}
