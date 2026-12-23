import type { Observable } from 'rxjs';
import type { AgentConsoleProjectMetadata } from './AgentConsoleProjectMetadata';

/** Session row shown on Home. */
export interface AgentHomeSession {
    id: string;
    title: string;
    projectId: string;
    lastActiveAt: number;
    pinned?: boolean;
    archived?: boolean;
}

/** Pending approval summary projected into Home attention badges. */
export interface AgentHomeApprovalSummary {
    count: number;
    sessionCounts: Record<string, number>;
}

export interface AgentHomeProjectGitDetail {
    workspace?: string;
    gitAvailable: boolean;
    branch?: string;
    modified: number;
}

export interface AgentHomeProjectOverview {
    metadata: Record<string, AgentConsoleProjectMetadata>;
    details: Record<string, AgentHomeProjectGitDetail>;
}

/** Reactive snapshot rendered by Home; exposed as an Observable data source. */
export interface AgentHomeViewData {
    sessions: AgentHomeSession[];
    approvals: AgentHomeApprovalSummary;
    metadata: Record<string, AgentConsoleProjectMetadata>;
    details: Record<string, AgentHomeProjectGitDetail>;
}

/**
 * Platform-neutral Home data/navigation adapter.
 * Web supplies the session catalog + workspace metadata RPC + router; console/TUI
 * hosts can bind their own session store and navigation.
 */
export interface AgentHomeAdapter {
    listSessions(options?: { includeArchived?: boolean }): Promise<AgentHomeSession[]>;
    pendingApprovals(): Promise<AgentHomeApprovalSummary>;
    loadProjectOverview(sessions: readonly AgentHomeSession[]): Promise<AgentHomeProjectOverview>;
    createSession(workspace?: string): Promise<AgentHomeSession | undefined>;
    setTitle(sessionId: string, title: string): Promise<void>;
    setPinned(sessionId: string, pinned: boolean): Promise<void>;
    setArchived(sessionId: string, archived: boolean): Promise<void>;
    route(projectId: string, sessionId: string): string;
    navigate(url: string): void;
    openProjectSettings(workspace?: string): void;
    /** Optional cold Observable data source; when present Home binds directly to it. */
    observeHome?(): Observable<AgentHomeViewData>;
}
