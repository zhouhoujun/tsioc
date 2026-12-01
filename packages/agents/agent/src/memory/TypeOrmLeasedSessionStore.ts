import { TypeormAdapter } from '@tsdi/typeorm-adapter';
import type { AgentMessage } from '../runtime/AgentMessage';
import type { AgentState } from '../runtime/AgentState';
import { truncateSessionMessages } from './SessionMessageTruncation';
import { SessionStore, AgentSessionEventInfo, AgentSessionExecutionInfo } from './SessionStore';
import { acquireSessionLease, releaseSessionLease, renewSessionLease } from './SessionLeaseStore';
import {
    listRunningSessionExecutions,
    recoverInterruptedSessionExecutions,
    recordSessionExecutionStarted,
    settleSessionExecution
} from './SessionExecutionStore';
import { appendSessionEvent, compactSessionEvents, listSessionEvents } from './SessionEventStore';

/** Cross-process lease/execution methods shared by TypeORM session stores. */
export abstract class TypeOrmLeasedSessionStore extends SessionStore {
    private appendedEventCounts = new Map<string, number>();

    protected abstract get leaseAdapter(): TypeormAdapter;

    /** Persistence transform (media/blob extraction); stores without blobs return the message as-is. */
    protected async prepareMessageForStorage(message: AgentMessage): Promise<AgentMessage> { return message; }

    /** Append-only logs are compacted into a snapshot once they outgrow this many appends. */
    protected get autoCompactEventThreshold(): number { return 2000; }

    /** Events retained after an automatic compaction (new events continue after it). */
    protected get autoCompactKeepLast(): number { return 500; }

    async acquireTurnLease(sessionId: string, ownerId: string, ttlMs: number): Promise<boolean> {
        return acquireSessionLease(this.leaseAdapter, sessionId, ownerId, ttlMs);
    }

    async renewTurnLease(sessionId: string, ownerId: string, ttlMs: number): Promise<boolean> {
        return renewSessionLease(this.leaseAdapter, sessionId, ownerId, ttlMs);
    }

    async releaseTurnLease(sessionId: string, ownerId: string): Promise<void> {
        await releaseSessionLease(this.leaseAdapter, sessionId, ownerId);
    }

    async recordExecutionStarted(sessionId: string, ownerId: string): Promise<void> {
        await recordSessionExecutionStarted(this.leaseAdapter, sessionId, ownerId);
    }

    async settleExecution(sessionId: string, ownerId: string, state: string, error?: string): Promise<void> {
        await settleSessionExecution(this.leaseAdapter, sessionId, ownerId, state, error);
    }

    async listRunningExecutions(): Promise<AgentSessionExecutionInfo[]> {
        return listRunningSessionExecutions(this.leaseAdapter);
    }

    async recoverInterruptedExecutions(): Promise<AgentSessionExecutionInfo[]> {
        return recoverInterruptedSessionExecutions(this.leaseAdapter);
    }

    async append(sessionId: string, message: AgentMessage): Promise<AgentState> {
        const attributed = await this.attributeMessageSection(sessionId, message);
        const stored = await this.prepareMessageForStorage(attributed);
        const state = await this.appendRaw(sessionId, stored);
        await this.appendSessionEvent(sessionId, 'message.appended', {
            messageId: stored.id,
            role: stored.role,
            contentLength: String(stored.content ?? '').length,
            ...(stored.toolCallId ? { toolCallId: stored.toolCallId } : {}),
            // Full snapshot enables event replay without reading the session row.
            message: stored
        }).catch(() => undefined);
        await this.maybeAutoCompactEvents(sessionId);
        return state;
    }

    private async maybeAutoCompactEvents(sessionId: string): Promise<void> {
        const next = (this.appendedEventCounts.get(sessionId) ?? 0) + 1;
        if (next < this.autoCompactEventThreshold) {
            this.appendedEventCounts.set(sessionId, next);
            return;
        }
        this.appendedEventCounts.set(sessionId, 0);
        await compactSessionEvents(this.leaseAdapter, sessionId, this.autoCompactKeepLast).catch(() => undefined);
    }

    async truncateMessages(sessionId: string, keepCount: number): Promise<void> {
        await truncateSessionMessages(this.leaseAdapter, sessionId, keepCount);
        await this.appendSessionEvent(sessionId, 'messages.truncated', { keepCount }).catch(() => undefined);
    }

    async appendSessionEvent(sessionId: string, type: string, payload: Record<string, any> = {}): Promise<AgentSessionEventInfo> {
        return appendSessionEvent(this.leaseAdapter, sessionId, type, payload);
    }

    async listSessionEvents(sessionId: string, afterId = 0, limit = 500): Promise<AgentSessionEventInfo[]> {
        return listSessionEvents(this.leaseAdapter, sessionId, afterId, limit);
    }

    async compactSessionEvents(sessionId: string, keepLast = 100): Promise<{ removed: number; snapshotId?: number }> {
        return compactSessionEvents(this.leaseAdapter, sessionId, keepLast);
    }
}
