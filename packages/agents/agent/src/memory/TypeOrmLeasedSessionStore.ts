import { TypeormAdapter } from '@tsdi/typeorm-adapter';
import { SessionStore, AgentSessionExecutionInfo } from './SessionStore';
import { acquireSessionLease, releaseSessionLease, renewSessionLease } from './SessionLeaseStore';
import {
    listRunningSessionExecutions,
    recoverInterruptedSessionExecutions,
    recordSessionExecutionStarted,
    settleSessionExecution
} from './SessionExecutionStore';

/** Cross-process lease/execution methods shared by TypeORM session stores. */
export abstract class TypeOrmLeasedSessionStore extends SessionStore {
    protected abstract get leaseAdapter(): TypeormAdapter;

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
}
