import type { AgentSessionExecutionState } from './AgentRuntime';
import type { SessionExecutionCoordinator } from './SessionExecutionCoordinator';
import type { SessionStore } from '../memory/SessionStore';

/** Merge this process's coordinator state with the durable cross-process claim. */
export async function describeSessionExecutionState(
    sessionId: string,
    coordinator: SessionExecutionCoordinator,
    sessions: SessionStore
): Promise<AgentSessionExecutionState> {
    const local = coordinator.describe(sessionId);
    let running: import('../memory/SessionStore').AgentSessionExecutionInfo | undefined;
    try {
        running = (await sessions.listRunningExecutions()).find(row => row.sessionId === sessionId);
    } catch {
        running = undefined;
    }
    return {
        sessionId,
        ...local,
        ...(running ? { running: { ownerId: running.ownerId, state: running.state, startedAt: running.startedAt, updatedAt: running.updatedAt } } : {})
    };
}
