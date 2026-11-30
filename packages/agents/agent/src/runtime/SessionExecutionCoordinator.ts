import type { SessionStore } from '../memory/SessionStore';
import { SessionTurnLeaseManager } from './SessionTurnLeaseManager';

export interface SessionExecutionCoordinatorOptions {
    ownerId: string;
    maxPending?: number;
    leaseTtlMs?: number;
    heartbeatMs?: number;
}

/**
 * One process's view of durable session execution: the DB lease, the in-process
 * queue and the settlement point for `awaitIdle`. The DB lease is the cross-process
 * guard; this coordinator is the only local place that owns the transition from
 * "queued" to "running" to "idle".
 */
export class SessionExecutionCoordinator {
    protected readonly leases: SessionTurnLeaseManager;
    protected readonly running = new Set<string>();
    protected readonly queues = new Map<string, Array<() => void>>();
    protected readonly depths = new Map<string, number>();
    protected readonly idleWaiters = new Map<string, Array<() => void>>();

    constructor(
        protected readonly sessions: SessionStore,
        protected readonly options: SessionExecutionCoordinatorOptions
    ) {
        this.leases = new SessionTurnLeaseManager(
            sessions,
            options.ownerId,
            options.leaseTtlMs,
            options.heartbeatMs
        );
    }

    get maxPending(): number {
        const value = Math.floor(Number(this.options.maxPending) || 0);
        return value > 0 ? value : 32;
    }

    activeIds(): string[] {
        return Array.from(this.running);
    }

    isActive(sessionId: string): boolean {
        return this.running.has(sessionId);
    }

    pendingDepth(sessionId: string): number {
        return this.depths.get(sessionId) ?? 0;
    }

    /** Observable local execution state for status/RPC consumers. */
    describe(sessionId: string): { active: boolean; pending: number } {
        return { active: this.running.has(sessionId), pending: this.pendingDepth(sessionId) };
    }

    async enter(sessionId: string): Promise<() => void> {
        const releaseLease = await this.leases.enter(sessionId);
        const currentDepth = this.depths.get(sessionId) ?? 0;
        if (currentDepth >= this.maxPending) {
            releaseLease();
            throw new Error(`Session '${sessionId}' turn queue limit reached.`);
        }
        this.depths.set(sessionId, currentDepth + 1);

        if (this.running.has(sessionId)) {
            await new Promise<void>(resolve => {
                const queue = this.queues.get(sessionId) ?? [];
                queue.push(resolve);
                this.queues.set(sessionId, queue);
            });
        } else {
            this.running.add(sessionId);
            await this.sessions.recordExecutionStarted(sessionId, this.options.ownerId);
        }

        let released = false;
        return () => {
            if (released) {
                return;
            }
            released = true;
            const depth = this.depths.get(sessionId) ?? 1;
            if (depth <= 1) {
                this.depths.delete(sessionId);
            } else {
                this.depths.set(sessionId, depth - 1);
            }

            const queue = this.queues.get(sessionId);
            const next = queue?.shift();
            if (queue && !queue.length) {
                this.queues.delete(sessionId);
            }
            if (next) {
                releaseLease();
                next();
                return;
            }
            this.running.delete(sessionId);
            this.resolveIdle(sessionId);
            void this.sessions.settleExecution(sessionId, this.options.ownerId, 'completed').catch(() => undefined);
            releaseLease();
        };
    }

    /** Mark executions whose lease disappeared/expired as interrupted. */
    recover(): Promise<import('../memory/SessionStore').AgentSessionExecutionInfo[]> {
        return this.sessions.recoverInterruptedExecutions();
    }

    /** Resolves when this process owns no running turn for the session. */
    awaitIdle(sessionId: string): Promise<void> {
        if (!this.running.has(sessionId)) {
            return Promise.resolve();
        }
        return new Promise<void>(resolve => {
            const waiters = this.idleWaiters.get(sessionId) ?? [];
            waiters.push(resolve);
            this.idleWaiters.set(sessionId, waiters);
        });
    }

    protected resolveIdle(sessionId: string): void {
        const waiters = this.idleWaiters.get(sessionId);
        if (!waiters?.length) {
            return;
        }
        this.idleWaiters.delete(sessionId);
        waiters.forEach(resolve => resolve());
    }
}
