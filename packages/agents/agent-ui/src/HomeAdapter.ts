import type { Observable } from 'rxjs';
import type { ProjectMetadata } from './ProjectMetadata';

/** Session row shown on Home. */
export interface HomeSession {
    id: string;
    title: string;
    projectId: string;
    lastActiveAt: number;
    pinned?: boolean;
    archived?: boolean;
}

/** Pending approval summary projected into Home attention badges. */
export interface HomeApprovalSummary {
    count: number;
    sessionCounts: Record<string, number>;
}

export interface HomeProjectGitDetail {
    workspace?: string;
    gitAvailable: boolean;
    branch?: string;
    modified: number;
}

export interface HomeProjectOverview {
    metadata: Record<string, ProjectMetadata>;
    details: Record<string, HomeProjectGitDetail>;
}

/** Reactive snapshot rendered by Home; exposed as an Observable data source. */
export interface HomeViewData {
    sessions: HomeSession[];
    approvals: HomeApprovalSummary;
    metadata: Record<string, ProjectMetadata>;
    details: Record<string, HomeProjectGitDetail>;
}

/**
 * Platform-neutral Home data/navigation adapter.
 * Web supplies the session catalog + workspace metadata RPC + router; console/TUI
 * hosts can bind their own session store and navigation.
 */
export interface HomeAdapter {
    listSessions(options?: { includeArchived?: boolean }): Promise<HomeSession[]>;
    pendingApprovals(): Promise<HomeApprovalSummary>;
    loadProjectOverview(sessions: readonly HomeSession[]): Promise<HomeProjectOverview>;
    createSession(workspace?: string): Promise<HomeSession | undefined>;
    setTitle(sessionId: string, title: string): Promise<void>;
    setPinned(sessionId: string, pinned: boolean): Promise<void>;
    setArchived(sessionId: string, archived: boolean): Promise<void>;
    route(projectId: string, sessionId: string): string;
    navigate(url: string): void;
    openProjectSettings(workspace?: string): void;
    /** Optional cold Observable data source; when present Home binds directly to it. */
    observeHome?(): Observable<HomeViewData>;
}
