import { TypeormAdapter } from '@tsdi/typeorm-adapter';
import { In } from 'typeorm';
import { AgentSessionExecutionEntity } from './entities-execution';
import { queueTransaction } from './TransactionQueue';
import { appendSessionEvent } from './SessionEventStore';

export interface AgentSessionExecutionInfo {
    sessionId: string;
    ownerId: string;
    state: string;
    startedAt: number;
    updatedAt: number;
    error?: string;
}

function toInfo(row: AgentSessionExecutionEntity): AgentSessionExecutionInfo {
    return {
        sessionId: row.sessionId,
        ownerId: row.ownerId,
        state: row.state,
        startedAt: Number(row.startedAt),
        updatedAt: Number(row.updatedAt),
        ...(row.error ? { error: row.error } : {})
    };
}

export async function recordSessionExecutionStarted(
    adapter: TypeormAdapter,
    sessionId: string,
    ownerId: string
): Promise<void> {
    await queueTransaction(adapter, async manager => {
        const repo = manager.getRepository(AgentSessionExecutionEntity);
        const now = Date.now();
        const existing = await repo.findOne({ where: { sessionId } as any });
        const row = existing ?? repo.create({ sessionId });
        row.ownerId = ownerId;
        row.state = 'running';
        row.startedAt = existing ? Number(existing.startedAt) : now;
        row.updatedAt = now;
        row.error = null;
        await repo.save(row);
        await appendSessionEvent(adapter, sessionId, 'execution.started', { ownerId, startedAt: row.startedAt }, manager);
    });
}

export async function settleSessionExecution(
    adapter: TypeormAdapter,
    sessionId: string,
    ownerId: string,
    state: string,
    error?: string
): Promise<void> {
    await queueTransaction(adapter, async manager => {
        const now = Date.now();
        await manager.getRepository(AgentSessionExecutionEntity).createQueryBuilder()
            .update(AgentSessionExecutionEntity)
            .set({ state, updatedAt: now, error: error ?? null } as any)
            .where('sessionId = :sessionId AND ownerId = :ownerId', { sessionId, ownerId })
            .execute();
        await appendSessionEvent(adapter, sessionId, `execution.${state}`, { ownerId, error: error ?? null }, manager);
    });
}

export async function listRunningSessionExecutions(adapter: TypeormAdapter): Promise<AgentSessionExecutionInfo[]> {
    const rows = await adapter.getRepository(AgentSessionExecutionEntity).find({ where: { state: 'running' } as any });
    return rows.map(toInfo);
}

/** Mark executions whose lease is gone/expired as interrupted; returns the affected rows. */
export async function recoverInterruptedSessionExecutions(adapter: TypeormAdapter): Promise<AgentSessionExecutionInfo[]> {
    const now = Date.now();
    return queueTransaction(adapter, async manager => {
        const execution = manager.getRepository(AgentSessionExecutionEntity);
        const running = await execution.find({ where: { state: 'running' } as any });
        if (!running.length) {
            return [] as AgentSessionExecutionInfo[];
        }
        const leases = await manager.query(
            'SELECT sessionId FROM agent_session_lease WHERE leaseUntil > ?',
            [now]
        ) as Array<{ sessionId: string }>;
        const live = new Set(leases.map(row => String(row.sessionId)));
        const stale = running.filter(row => !live.has(String(row.sessionId)));
        if (stale.length) {
            await execution.createQueryBuilder()
                .update(AgentSessionExecutionEntity)
                .set({ state: 'interrupted', updatedAt: now, error: 'interrupted by restart' } as any)
                .where({ sessionId: In(stale.map(row => row.sessionId)) } as any)
                .execute();
            for (const row of stale) {
                await appendSessionEvent(adapter, row.sessionId, 'execution.interrupted', {
                    ownerId: row.ownerId,
                    error: 'interrupted by restart'
                }, manager);
            }
        }
        return stale.map(row => ({ ...toInfo(row), state: 'interrupted', error: 'interrupted by restart', updatedAt: now }));
    });
}
