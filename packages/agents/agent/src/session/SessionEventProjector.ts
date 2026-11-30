import type { AgentSessionEventInfo } from '../memory/SessionStore';
import type { AgentMessage } from '../runtime/AgentMessage';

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
    const snapshot = latestSessionSnapshot(events);
    let cutoff = -1;
    if (snapshot) {
        const state = snapshot.payload?.projection ?? {};
        projection.messageCount = Number(state.messageCount ?? 0);
        projection.roles = { ...(state.roles ?? {}) };
        if (state.lastMessageId) {
            projection.lastMessageId = String(state.lastMessageId);
        }
        if (state.execution) {
            projection.execution = state.execution;
        }
        cutoff = snapshotCutoff(snapshot);
    }
    for (const event of events) {
        projection.lastEventId = Math.max(projection.lastEventId, Number(event.id) || 0);
        projection.counts[event.type] = (projection.counts[event.type] ?? 0) + 1;
        if (event.type === 'session.snapshot') {
            continue;
        }
        if (snapshot && event.id <= cutoff) {
            continue;
        }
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
        if (event.type === 'messages.replaced') {
            const replaced = Array.isArray(payload.messages) ? payload.messages : [];
            projection.messageCount = replaced.length;
            projection.roles = {};
            for (const message of replaced) {
                const role = String(message?.role || 'unknown');
                projection.roles[role] = (projection.roles[role] ?? 0) + 1;
            }
            projection.lastMessageId = replaced.length ? String(replaced[replaced.length - 1]?.id) : undefined;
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

export interface SessionEventVerification {
    matches: boolean;
    projection: SessionEventProjection;
    actual: { messageCount: number; lastMessageId?: string; roles: Record<string, number> };
}

/** Compare the event projection with the current read model; useful for shadow reads. */
export function verifySessionEventProjection(
    sessionId: string,
    events: AgentSessionEventInfo[],
    messages: Array<{ id: string; role: string }>
): SessionEventVerification {
    const projection = projectSessionEvents(sessionId, events);
    const roles: Record<string, number> = {};
    for (const message of messages) {
        roles[message.role] = (roles[message.role] ?? 0) + 1;
    }
    const lastMessageId = messages.length ? messages[messages.length - 1].id : undefined;
    return {
        matches: projection.messageCount === messages.length
            && (!projection.lastMessageId || projection.lastMessageId === lastMessageId),
        projection,
        actual: { messageCount: messages.length, ...(lastMessageId ? { lastMessageId } : {}), roles }
    };
}

/** Reconstruct the transcript from full message snapshots in the event log. */
export function replaySessionMessages(events: AgentSessionEventInfo[]): AgentMessage[] {
    const snapshot = latestSessionSnapshot(events);
    const messages: AgentMessage[] = snapshot && Array.isArray(snapshot.payload?.messages)
        ? [...snapshot.payload.messages as AgentMessage[]]
        : [];
    const cutoff = snapshot ? snapshotCutoff(snapshot) : -1;
    for (const event of events) {
        if (event.type === 'session.snapshot') {
            continue;
        }
        if (snapshot && event.id <= cutoff) {
            continue;
        }
        const payload = event.payload ?? {};
        if (event.type === 'message.appended') {
            const message = payload.message as AgentMessage | undefined;
            if (message && typeof message === 'object') {
                messages.push(message);
            }
            continue;
        }
        if (event.type === 'messages.truncated') {
            const keep = Number(payload.keepCount);
            if (Number.isFinite(keep)) {
                messages.splice(Math.max(0, keep));
            }
            continue;
        }
        if (event.type === 'messages.replaced') {
            const replaced = Array.isArray(payload.messages) ? payload.messages as AgentMessage[] : [];
            messages.splice(0, messages.length, ...replaced);
        }
    }
    return messages;
}

function latestSessionSnapshot(events: AgentSessionEventInfo[]): AgentSessionEventInfo | undefined {
    let snapshot: AgentSessionEventInfo | undefined;
    for (const event of events) {
        if (event.type === 'session.snapshot' && (!snapshot || event.id > snapshot.id)) {
            snapshot = event;
        }
    }
    return snapshot;
}

/** Events at or before this id are already represented by the snapshot state. */
function snapshotCutoff(snapshot: AgentSessionEventInfo): number {
    const source = Number(snapshot.payload?.sourceLastEventId);
    return Number.isFinite(source) ? source : Number(snapshot.id);
}

export interface SessionEventReplayVerification {
    matches: boolean;
    replayedCount: number;
    actualCount: number;
    firstMismatch?: { index: number; field: 'id' | 'role' | 'content' | 'toolCallId' | 'name' | 'length' };
}

const REPLAY_FIELDS = ['id', 'role', 'content', 'toolCallId', 'name'] as const;

/** Compare a replayed transcript with the current read model message by message. */
export function verifySessionEventReplay(
    replayed: AgentMessage[],
    actual: AgentMessage[]
): SessionEventReplayVerification {
    const length = Math.min(replayed.length, actual.length);
    for (let index = 0; index < length; index++) {
        for (const field of REPLAY_FIELDS) {
            const replayedValue = (replayed[index] as any)?.[field] ?? null;
            const actualValue = (actual[index] as any)?.[field] ?? null;
            if (replayedValue !== actualValue) {
                return {
                    matches: false,
                    replayedCount: replayed.length,
                    actualCount: actual.length,
                    firstMismatch: { index, field }
                };
            }
        }
    }
    return {
        matches: replayed.length === actual.length,
        replayedCount: replayed.length,
        actualCount: actual.length,
        ...(replayed.length === actual.length ? {} : { firstMismatch: { index: length, field: 'length' as const } })
    };
}
