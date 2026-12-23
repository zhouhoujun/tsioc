import type { AgentSessionState } from './AgentSessionState';
import type { SessionProjectGroup, SessionService } from './SessionService';
import { initializeSessionTabSeen } from './SessionTabNavigation';

export interface SessionRefreshHost {
    state: AgentSessionState;
    sessionService?: SessionService | null;
    flattenProjectSessions(groups: SessionProjectGroup[]): Array<{
        id: string;
        current: boolean;
        workspace?: string;
        createdAt?: number;
        updatedAt?: number;
        messageCount?: number;
        summary?: string;
        title?: string;
        pinned?: boolean;
        archived?: boolean;
        projectKey?: string;
        projectId?: string;
        primaryThreadId?: string;
        rootRequest?: string;
        focusSummary?: string;
        projectLabel?: string;
        projectSessionCount?: number;
    }>;
    refreshProjectContext(): void;
    refreshProjects(): void;
    refreshThreads(): void;
    updateTerminalTitle(): void;
}

/** Refresh the session picker, preferring project-grouped sessions. */
export async function refreshSessionsView(
    host: SessionRefreshHost,
    currentSessionId = host.state.sessionId
): Promise<void> {
    if (!host.sessionService) {
        return;
    }
    const groups = await host.sessionService.listProjectSessions(currentSessionId);
    if (currentSessionId !== host.state.sessionId) {
        return;
    }
    const groupedSessions = host.flattenProjectSessions(groups);
    if (groupedSessions.length) {
        host.state.setSessions(groupedSessions);
        initializeSessionTabSeen(host.state);
        host.refreshProjectContext();
        host.refreshProjects();
        host.refreshThreads();
        return;
    }
    const sessions = await host.sessionService.listSessions(currentSessionId);
    if (currentSessionId !== host.state.sessionId) {
        return;
    }
    if (!sessions.length) {
        host.state.setSessions([]);
        host.state.setProjects([]);
        host.state.setThreads([]);
        host.state.setProjectContext();
        host.updateTerminalTitle();
        return;
    }
    host.state.setSessions(sessions.map(item => ({
        id: item.id,
        current: !!item.current,
        workspace: item.workspace,
        createdAt: item.createdAt,
        updatedAt: item.lastActiveAt,
        messageCount: item.messageCount,
        summary: item.summary,
        title: item.title,
        pinned: !!item.pinned,
        archived: !!item.archived,
        projectKey: item.projectKey,
        projectId: item.projectId,
        primaryThreadId: item.primaryThreadId,
        originThreadId: item.originThreadId,
        sessionRole: item.sessionRole,
        rootRequest: item.rootRequest,
        focusSummary: item.focusSummary,
        projectLabel: item.projectId || item.focusSummary || item.workspace || item.primaryThreadId || item.rootRequest || item.id,
        sections: Array.isArray(item.sections) ? item.sections : undefined
    })));
    initializeSessionTabSeen(host.state);
    host.refreshProjectContext();
    host.refreshProjects();
    host.refreshThreads();
}
