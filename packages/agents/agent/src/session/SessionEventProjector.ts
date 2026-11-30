import type { AgentSessionEventInfo } from '../memory/SessionStore';

export interface SessionEventProjection {
    sessionId: string;
    lastEventId: number;
    messageCount: number;
    lastMessageId?: string;
    roles: Record<string, number>;
    execution?: {
        ownerId?: string;
        state: string;
        error?: string;
    };
    counts: Record<string, number>;
}

/**
 * Minimal projection over durable session events. It intentionally derives only
 * stable read fields; full transcript projection can grow from the same log
 * without changing event producers.
 */
export function projectSessionEvents(sessionId: string, events: AgentSessionEventInfo[]): SessionEventProjection {
    const projection: SessionEventProjection = {
        sessionId,
        lastEventId: 0,
        messageCount: 0,
        roles: {},
        counts: {}
    };
    for (const event of events) {
        projection.lastEventId = Math.max(projection.lastEventId, Number(event.id) || 0);
        projection.counts[event.type] = (projection.counts[event.type] ?? 0) + 1;
        const payload = event.payload ?? {};
        if (event.type === 'message.appended') {
            projection.messageCount += 1;
            const role = String(payload.role || 'unknown');
            projection.roles[role] = (projection.roles[role] ?? 0) + 1;
            if (payload.messageId) {
                projection.lastMessageId = String(payload.messageId);
            }
            continue;
        }
        if (event.type === 'messages.truncated') {
            const keep = Number(payload.keepCount);
            projection.messageCount = Number.isFinite(keep) ? Math.max(0, keep) : projection.messageCount;
            continue;
        }
        if (event.type.startsWith('execution.')) {
            const state = event.type.slice('execution.'.length);
            projection.execution = {
                ...(payload.ownerId ? { ownerId: String(payload.ownerId) } : {}),
                state,
                ...(payload.error ? { error: String(payload.error) } : {})
            };
        }
    }
    return projection;
}
