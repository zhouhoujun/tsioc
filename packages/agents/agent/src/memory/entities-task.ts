import { Column, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

@Entity()
export class AgentBackgroundTaskEntity {
    @PrimaryGeneratedColumn('uuid')
    rowId!: string;

    @Column()
    taskId!: string;

    @Column()
    sessionId!: string;

    @Column({ type: 'varchar' })
    status!: string;

    @Column({ type: 'text' })
    goal!: string;

    @Column({ type: 'bigint' })
    startedAt!: number;

    @Column({ type: 'bigint', nullable: true })
    finishedAt!: number | null;

    @Column({ type: 'bigint', nullable: true })
    updatedAt!: number | null;

    @Column({ type: 'simple-json', nullable: true })
    result!: Record<string, any> | null;

    @Column({ type: 'simple-json', nullable: true })
    input!: Record<string, any> | null;

    @Column({ type: 'text', nullable: true })
    error!: string | null;

    @Column({ type: 'float', nullable: true })
    progress!: number | null;

    @Column({ type: 'int', nullable: true })
    retryCount!: number | null;

    @Column({ type: 'simple-json', nullable: true })
    usage!: Record<string, any> | null;

    @Column({ type: 'simple-json', nullable: true })
    cause!: Record<string, any> | null;
}

@Entity()
export class AgentEvalReportEntity {
    @PrimaryColumn()
    id!: string;

    @Column({ type: 'simple-json' })
    report!: Record<string, any>;

    @Column({ type: 'bigint' })
    startedAt!: number;
}

/**
 * Persisted turn undo/redo history (turn boundaries + redo payloads) and the
 * matching file-snapshot stacks, so `/undo` survives a process restart.
 * One row per session; the arrays are bounded by the in-memory stack limits.
 */
@Entity()
export class AgentTurnHistoryEntity {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column({ unique: true })
    sessionId!: string;

    @Column({ type: 'simple-json', nullable: true })
    turnUndo!: any[] | null;

    @Column({ type: 'simple-json', nullable: true })
    turnRedo!: any[] | null;

    @Column({ type: 'simple-json', nullable: true })
    fileUndo!: any[] | null;

    @Column({ type: 'simple-json', nullable: true })
    fileRedo!: any[] | null;

    @Column({ type: 'bigint' })
    updatedAt!: number;
}

