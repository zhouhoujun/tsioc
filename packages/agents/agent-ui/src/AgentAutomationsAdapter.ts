import { InjectToken } from '@tsdi/ioc';

/** Scheduled job shown by the shared Automations view. */
export interface AgentAutomationTask {
    id: string;
    sessionId: string;
    name?: string;
    prompt: string;
    scheduleType?: string;
    cronExpr?: string;
    intervalMs?: number;
    runAt?: number;
    nextRunAt?: number;
    lastRunAt?: number;
    createdAt?: number;
    paused?: boolean;
    running?: boolean;
    runCount?: number;
    failureCount?: number;
    manualRecoveryRequired?: boolean;
    lastError?: string;
}

/** Input for creating/updating one automation through the adapter. */
export interface AgentAutomationInput {
    sessionId: string;
    name?: string;
    prompt: string;
    delayMinutes?: number;
    intervalMinutes?: number;
    cronExpr?: string;
}

/** Session option used by the automation create form and title lookup. */
export interface AgentAutomationSession {
    id: string;
    title?: string;
    projectId?: string;
}

/**
 * Platform-neutral Automations data/navigation adapter.
 * Web supplies the gateway RPC + router implementation; console/TUI hosts can
 * bind their own scheduler/session implementation.
 */
export interface AgentAutomationsAdapter {
    list(): Promise<AgentAutomationTask[]>;
    listSessions(): Promise<AgentAutomationSession[]>;
    create(input: AgentAutomationInput): Promise<AgentAutomationTask | undefined>;
    update(taskId: string, input: AgentAutomationInput): Promise<AgentAutomationTask | undefined>;
    pause(taskId: string): Promise<void>;
    resume(taskId: string): Promise<void>;
    runNow(taskId: string): Promise<void>;
    recover(taskId: string): Promise<void>;
    cancel(taskId: string): Promise<void>;
    openSession(projectId: string, sessionId: string): void;
}

export const AGENT_AUTOMATIONS_ADAPTER = new InjectToken<AgentAutomationsAdapter>('AGENT_AUTOMATIONS_ADAPTER');
