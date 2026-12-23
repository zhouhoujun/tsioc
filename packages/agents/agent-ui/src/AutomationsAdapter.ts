import { InjectToken } from '@tsdi/ioc';

/** Scheduled job shown by the shared Automations view. */
export interface AutomationTask {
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
export interface AutomationInput {
    sessionId: string;
    name?: string;
    prompt: string;
    delayMinutes?: number;
    intervalMinutes?: number;
    cronExpr?: string;
}

/** Session option used by the automation create form and title lookup. */
export interface AutomationSession {
    id: string;
    title?: string;
    projectId?: string;
}

/**
 * Platform-neutral Automations data/navigation adapter.
 * Web supplies the gateway RPC + router implementation; console/TUI hosts can
 * bind their own scheduler/session implementation.
 */
export interface AutomationsAdapter {
    list(): Promise<AutomationTask[]>;
    listSessions(): Promise<AutomationSession[]>;
    create(input: AutomationInput): Promise<AutomationTask | undefined>;
    update(taskId: string, input: AutomationInput): Promise<AutomationTask | undefined>;
    pause(taskId: string): Promise<void>;
    resume(taskId: string): Promise<void>;
    runNow(taskId: string): Promise<void>;
    recover(taskId: string): Promise<void>;
    cancel(taskId: string): Promise<void>;
    openSession(projectId: string, sessionId: string): void;
}

export const AGENT_AUTOMATIONS_ADAPTER = new InjectToken<AutomationsAdapter>('AGENT_AUTOMATIONS_ADAPTER');
