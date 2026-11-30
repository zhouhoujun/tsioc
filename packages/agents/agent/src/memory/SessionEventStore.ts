import { TypeormAdapter } from '@tsdi/typeorm-adapter';
import { AgentSessionEventEntity } from './entities-session-event';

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
