import { ApplicationContext, UuidGenerator } from '@tsdi/core';
import { Inject, Injectable, Optional, token } from '@tsdi/ioc';
import {
    AgentBackgroundTaskCompletedEvent,
    AgentBackgroundTaskFailedEvent,
    AgentBackgroundTaskStartedEvent
} from '@tsdi/agent';
import {
    BACKGROUND_TASK_HISTORY_STORE,
    BackgroundTaskHistoryStore,
    BackgroundTaskRecord
} from './background-task-store';

export type { BackgroundTaskRecord, BackgroundTaskStatus } from './background-task-store';
export { BACKGROUND_TASK_HISTORY_STORE, TypeOrmBackgroundTaskStore } from './background-task-store';

export interface BackgroundTaskReport {
    summary?: string;
    diff?: string;
    completed?: string[];
    nextSteps?: string[];
    risks?: string[];
    artifacts?: string[];
}

export interface BackgroundTaskRunRequest {
    prompt: string;
    sessionId?: string;
    toolsets?: string[];
    systemPrompt?: string;
    model?: string;
    temperature?: number;
    maxTokens?: number;
    maxTurns?: number;
    parentSessionId?: string;
    workerClass?: string;
    profile?: string;
    reasoning?: boolean;
    concurrency?: number;
    secrets?: Record<string, string>;
    archetype?: string;
    skills?: string[];
    permissions?: { allow?: string[]; deny?: string[] };
    /** Optional workspace for the worker session (managed worktree). */
    workspace?: string;
}

export interface BackgroundTaskRunResult {
    content: string;
    sessionId?: string;
    turnCount: number;
    toolCalls: number;
    model?: string;
    finishReason?: string;
    usage?: Record<string, any>;
    report?: BackgroundTaskReport;
}

export interface BackgroundTaskRunner {
    run(request: BackgroundTaskRunRequest): Promise<BackgroundTaskRunResult>;
}

export interface BackgroundTaskCancelOutcome {
    id: string;
    cancelled: boolean;
    reason?: 'not-found' | 'not-running';
}

export interface BackgroundTaskRestoreOutcome {
    id: string;
    restored: boolean;
    reason?: 'not-found' | 'not-cancelled' | 'already-finished';
}

/**
 * DI token for the nested-agent runner used by background tasks. Registered
 * with `useExisting: NestedAgentRunner` by the tools provider; a separate
 * token avoids a load-order cycle with nested-agent-runner.ts.
 */
export const BACKGROUND_TASK_RUNNER = token<BackgroundTaskRunner>('BACKGROUND_TASK_RUNNER');

const MAX_GOAL_CHARS = 200;
const WAIT_POLL_INTERVAL_MS = 100;

function truncateGoal(prompt: string): string {
    const text = prompt.replace(/\s+/g, ' ').trim();
    return text.length > MAX_GOAL_CHARS ? `${text.slice(0, MAX_GOAL_CHARS)}...` : text;
}

/**
 * Fire-and-collect sub-agent execution (G20, P88): starts a nested agent
 * without blocking the current turn, tracks its status, publishes lifecycle
 * events through the application, and lets callers collect the result later.
 */
/** How many historical records hydration pulls back on first `/ps`. */
const HISTORY_HYDRATE_LIMIT = 200;
/** Persist a liveness timestamp while a task runs so restart recovery can tell dead work apart. */
export const BACKGROUND_TASK_HEARTBEAT_MS = 30_000;
/** A running record without a heartbeat inside this window is treated as interrupted. */
export const BACKGROUND_TASK_STALE_MS = 90_000;

@Injectable()
export class BackgroundTaskManager {
    private tasks = new Map<string, BackgroundTaskRecord>();
    private waiters = new Set<(record: BackgroundTaskRecord) => void>();
    private listeners = new Set<(record: BackgroundTaskRecord) => void>();
    /** ids whose underlying runner promise is still in flight (unsettled). */
    private pending = new Set<string>();
    /** undo buffer: snapshot of records captured at (batch) cancel time, keyed by task id. */
    private undoBuffer = new Map<string, BackgroundTaskRecord>();
    private hydrated = false;
    private hydrating?: Promise<void>;
    private heartbeatTimers = new Map<string, ReturnType<typeof setInterval>>();

    constructor(
        private uuid: UuidGenerator,
        @Optional() @Inject(BACKGROUND_TASK_RUNNER) private runner?: BackgroundTaskRunner | null,
        @Optional() private app?: ApplicationContext | null,
        @Optional() @Inject(BACKGROUND_TASK_HISTORY_STORE) private historyStore?: BackgroundTaskHistoryStore | null
    ) {
    }

    start(request: BackgroundTaskRunRequest, ownerSessionId: string): BackgroundTaskRecord {
        if (!this.runner) {
            throw new Error('BackgroundTaskManager requires a nested agent runner.');
        }
        const id = `bg-${this.uuid.generate()}`;
        const record: BackgroundTaskRecord = {
            id,
            sessionId: ownerSessionId,
            status: 'running',
            goal: truncateGoal(request.prompt),
            startedAt: Date.now(),
            updatedAt: Date.now(),
            retryCount: 0,
            progress: 0
        };
        this.tasks.set(id, record);
        this.notify(record);
        this.persist(record);
        this.publish(new AgentBackgroundTaskStartedEvent(this, ownerSessionId, id, record.goal));
        this.pending.add(id);
        this.startHeartbeat(id);
        void this.runner.run(request).then(
            result => this.finish(id, result),
            err => this.fail(id, err instanceof Error ? err : new Error(String(err)))
        );
        return this.clone(record);
    }

    get(taskId: string): BackgroundTaskRecord | undefined {
        const record = this.tasks.get(taskId);
        return record ? this.clone(record) : undefined;
    }

    list(ownerSessionId: string): BackgroundTaskRecord[] {
        return Array.from(this.tasks.values())
            .filter(record => record.sessionId === ownerSessionId)
            .sort((left, right) => right.startedAt - left.startedAt)
            .map(record => this.clone(record));
    }

    /**
     * Merge persisted history into the in-memory map (once per manager).
     *
     * `persist()` wrote every state change to the history store, but nothing
     * read it back, so `/ps all|completed|failed` only ever showed tasks from
     * the current process. Live records win over historical snapshots.
     */
    async hydrate(sessionId?: string): Promise<void> {
        if (this.hydrated) {
            return;
        }
        if (this.hydrating) {
            return this.hydrating;
        }
        const store = this.historyStore;
        if (!store || typeof store.pageAll !== 'function') {
            this.hydrated = true;
            return;
        }
        this.hydrating = (async () => {
            try {
                const page = sessionId && typeof store.pageBySession === 'function'
                    ? await store.pageBySession(sessionId, { limit: HISTORY_HYDRATE_LIMIT })
                    : await store.pageAll({ limit: HISTORY_HYDRATE_LIMIT });
                (page?.items || []).forEach(record => {
                    if (!record?.id || this.tasks.has(record.id)) {
                        return;
                    }
                    const next = this.clone(record);
                    if (next.status === 'running' && this.isStale(next)) {
                        next.status = 'failed';
                        next.finishedAt = Date.now();
                        next.updatedAt = Date.now();
                        next.error = 'Background task was interrupted by a process restart';
                        next.cause = { kind: 'interrupted', detail: next.error };
                        this.persist(next);
                    }
                    this.tasks.set(next.id, next);
                });
                this.hydrated = true;
            } catch {
                // History is best-effort; live tasks stay usable.
            } finally {
                this.hydrating = undefined;
            }
        })();
        return this.hydrating;
    }

    /** Snapshot of tasks across all sessions, newest first. */
    listAll(): BackgroundTaskRecord[] {
        return Array.from(this.tasks.values())
            .sort((left, right) => right.startedAt - left.startedAt)
            .map(record => this.clone(record));
    }

    /** Subscribe to task snapshots. Returns an unsubscribe function. */
    subscribe(listener: (record: BackgroundTaskRecord) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    cancelMany(taskIds: string[]): number {
        return this.cancelBatch(taskIds).filter(outcome => outcome.cancelled).length;
    }

    cancelBatch(taskIds: string[]): BackgroundTaskCancelOutcome[] {
        return Array.from(new Set(taskIds)).map(taskId => {
            const record = this.tasks.get(taskId);
            if (!record) {
                return { id: taskId, cancelled: false, reason: 'not-found' as const };
            }
            if (record.status !== 'running') {
                return { id: taskId, cancelled: false, reason: 'not-running' as const };
            }
            this.undoBuffer.set(taskId, this.clone(record));
            this.stopHeartbeat(taskId);
            record.status = 'cancelled';
            record.finishedAt = Date.now();
            record.updatedAt = Date.now();
            this.notify(record);
            this.persist(record);
            return { id: taskId, cancelled: true };
        });
    }

    restoreBatch(taskIds: string[]): BackgroundTaskRestoreOutcome[] {
        const ids = taskIds && taskIds.length ? Array.from(new Set(taskIds)) : Array.from(this.undoBuffer.keys());
        return ids.map(taskId => {
            const record = this.tasks.get(taskId);
            if (!record) {
                return { id: taskId, restored: false, reason: 'not-found' as const };
            }
            if (record.status !== 'cancelled') {
                return { id: taskId, restored: false, reason: 'not-cancelled' as const };
            }
            if (!this.pending.has(taskId)) {
                return { id: taskId, restored: false, reason: 'already-finished' as const };
            }
            record.status = 'running';
            record.finishedAt = undefined;
            record.updatedAt = Date.now();
            this.undoBuffer.delete(taskId);
            this.notify(record);
            this.persist(record);
            return { id: taskId, restored: true };
        });
    }

    cancel(taskId: string): boolean {
        return this.cancelBatch([taskId])[0]?.cancelled ?? false;
    }

    async wait(taskId: string, timeoutMs?: number): Promise<BackgroundTaskRecord> {
        const startedAt = Date.now();
        for (;;) {
            const record = this.tasks.get(taskId);
            if (record && record.status !== 'running') {
                return this.clone(record);
            }
            if (timeoutMs != null && Date.now() - startedAt >= timeoutMs) {
                return record ? this.clone(record) : { id: taskId, sessionId: '', status: 'cancelled' as const, goal: '', startedAt: 0 };
            }
            await new Promise(resolve => setTimeout(resolve, WAIT_POLL_INTERVAL_MS));
        }
    }

    private finish(taskId: string, result: BackgroundTaskRunResult): void {
        this.stopHeartbeat(taskId);
        this.pending.delete(taskId);
        const record = this.tasks.get(taskId);
        if (!record || record.status !== 'running') {
            return;
        }
        record.status = 'completed';
        record.finishedAt = Date.now();
        record.updatedAt = Date.now();
        record.result = result;
        record.progress = 1;
        if (result.usage) {
            record.usage = { ...result.usage };
        }
        this.notify(record);
        this.persist(record);
        this.publish(new AgentBackgroundTaskCompletedEvent(this, record.sessionId, taskId, result.report?.summary ?? this.truncate(result.content)));
    }

    private fail(taskId: string, error: Error): void {
        this.stopHeartbeat(taskId);
        this.pending.delete(taskId);
        const record = this.tasks.get(taskId);
        if (!record || record.status !== 'running') {
            return;
        }
        record.status = 'failed';
        record.finishedAt = Date.now();
        record.updatedAt = Date.now();
        record.error = error.message;
        record.cause = { kind: 'error', detail: error.message };
        this.notify(record);
        this.persist(record);
        this.publish(new AgentBackgroundTaskFailedEvent(this, record.sessionId, taskId, error));
    }

    private startHeartbeat(taskId: string): void {
        this.stopHeartbeat(taskId);
        const timer = setInterval(() => {
            const record = this.tasks.get(taskId);
            if (!record || record.status !== 'running') {
                this.stopHeartbeat(taskId);
                return;
            }
            record.updatedAt = Date.now();
            this.persist(record);
        }, BACKGROUND_TASK_HEARTBEAT_MS);
        (timer as any)?.unref?.();
        this.heartbeatTimers.set(taskId, timer);
    }

    private stopHeartbeat(taskId: string): void {
        const timer = this.heartbeatTimers.get(taskId);
        if (!timer) {
            return;
        }
        clearInterval(timer);
        this.heartbeatTimers.delete(taskId);
    }

    private isStale(record: BackgroundTaskRecord): boolean {
        const last = Number(record.updatedAt ?? record.startedAt ?? 0);
        return !last || Date.now() - last > BACKGROUND_TASK_STALE_MS;
    }

    /** Write the record snapshot through to the durable history store (fire-and-forget). */
    private persist(record: BackgroundTaskRecord): void {
        if (!this.historyStore) {
            return;
        }
        const snapshot = this.clone(record);
        void this.historyStore.put(snapshot).catch(() => {
            return;
        });
    }

    private notify(record: BackgroundTaskRecord): void {
        const snapshot = this.clone(record);
        this.waiters.forEach(waiter => {
            try {
                waiter(snapshot);
            } catch {
                return;
            }
        });
        this.listeners.forEach(listener => {
            try {
                listener(snapshot);
            } catch {
                return;
            }
        });
    }

    private publish(event: object): void {
        try {
            this.app?.publishEvent(event as any);
        } catch {
            return;
        }
    }

    private truncate(content: string): string | undefined {
        const text = String(content || '').replace(/\s+/g, ' ').trim();
        return text ? (text.length > MAX_GOAL_CHARS ? `${text.slice(0, MAX_GOAL_CHARS)}...` : text) : undefined;
    }

    private clone(record: BackgroundTaskRecord): BackgroundTaskRecord {
        return {
            ...record,
            ...(record.result ? { result: { ...record.result } } : {}),
            ...(record.usage ? { usage: { ...record.usage } } : {}),
            ...(record.cause ? { cause: { ...record.cause } } : {})
        };
    }
}
