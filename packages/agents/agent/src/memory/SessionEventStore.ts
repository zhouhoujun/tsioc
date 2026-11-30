import { TypeormAdapter } from '@tsdi/typeorm-adapter';
import { AgentSessionEventEntity } from './entities-session-event';
import { projectSessionEvents, replaySessionMessages } from '../session/SessionEventProjector';

export interface AgentSessionEventInfo {
    id: number;
    sessionId: string;
    type: string;
    payload: Record<string, any>;
    createdAt: number;
}

/** Append one durable session event inside the caller's transaction when provided. */
export async function appendSessionEvent(
    adapter: TypeormAdapter,
    sessionId: string,
    type: string,
    payload: Record<string, any> = {},
    manager?: any
): Promise<AgentSessionEventInfo> {
    const repo = (manager ?? adapter).getRepository(AgentSessionEventEntity);
    const row = repo.create({
        sessionId,
        type,
        payload,
        createdAt: Date.now()
    });
    const saved = await repo.save(row);
    return toInfo(saved);
}

export async function listSessionEvents(
    adapter: TypeormAdapter,
    sessionId: string,
    afterId = 0,
    limit = 500
): Promise<AgentSessionEventInfo[]> {
    const rows = await adapter.getRepository(AgentSessionEventEntity)
        .createQueryBuilder('event')
        .where('event.sessionId = :sessionId AND event.id > :afterId', { sessionId, afterId })
        .orderBy('event.id', 'ASC')
        .limit(Math.max(1, Math.min(5000, limit)))
        .getMany();
    return rows.map(toInfo);
}

function toInfo(row: AgentSessionEventEntity): AgentSessionEventInfo {
    return {
        id: Number(row.id),
        sessionId: row.sessionId,
        type: row.type,
        payload: row.payload ?? {},
        createdAt: Number(row.createdAt)
    };
}

export interface SessionEventCompactionResult {
    removed: number;
    snapshotId?: number;
}

/**
 * Replace old events with one `session.snapshot` event so the log stays bounded
 * while replay still reconstructs the same transcript.
 */
export async function compactSessionEvents(
    adapter: TypeormAdapter,
    sessionId: string,
    keepLast = 100
): Promise<SessionEventCompactionResult> {
    const repository = adapter.getRepository(AgentSessionEventEntity);
    const rows = await repository.find({ where: { sessionId } as any, order: { id: 'ASC' } as any });
    const keep = Math.max(0, Math.floor(Number(keepLast) || 0));
    // Only rewrite once the log outgrows the retention target.
    if (rows.length <= keep) {
        return { removed: 0 };
    }
    const events = rows.map(toInfo);
    const lastSourceId = events[events.length - 1].id;
    const messages = replaySessionMessages(events);
    const roles: Record<string, number> = {};
    let lastMessageId: string | undefined;
    for (const message of messages) {
        roles[message.role] = (roles[message.role] ?? 0) + 1;
        lastMessageId = message.id;
    }
    const projection = projectSessionEvents(sessionId, events);
    const payload = {
        messages,
        sourceEventCount: events.length,
        sourceLastEventId: lastSourceId,
        projection: {
            messageCount: messages.length,
            roles,
            ...(lastMessageId ? { lastMessageId } : {}),
            ...(projection.execution ? { execution: projection.execution } : {})
        }
    };
    let snapshotId: number | undefined;
    await adapter.getConnection().transaction(async manager => {
        const repo = manager.getRepository(AgentSessionEventEntity);
        const saved = await repo.save(repo.create({ sessionId, type: 'session.snapshot', payload, createdAt: Date.now() }));
        snapshotId = Number(saved.id);
        await repo.createQueryBuilder()
            .delete()
            .where('sessionId = :sessionId AND id <= :lastSourceId', { sessionId, lastSourceId })
            .execute();
    });
    return { removed: events.length, snapshotId };
}
