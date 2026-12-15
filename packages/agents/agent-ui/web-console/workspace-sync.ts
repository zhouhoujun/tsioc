export interface AgentWebWorkspaceRpc {
    request(method: string, params?: any): Promise<any>;
}

export interface AgentWebWorkspaceSessionEntry {
    id?: string;
    workspace?: string;
    projectId?: string;
    projectKey?: string;
}

export interface AgentWebWorkspaceSyncState {
    sessionId: string;
    workspace: string;
    sessions?: AgentWebWorkspaceSessionEntry[];
    setWorkspace(workspace: string): void;
    workspaceSwitchAction?: (workspace: string) => Promise<void> | void;
}

/**
 * Keep the local session catalog in step with a workspace switch so the routed
 * chat updates its URL project segment without waiting for a catalog refresh.
 */
export function updateAgentWebSessionWorkspace(state: AgentWebWorkspaceSyncState, workspace: string): void {
    const sessionId = String(state.sessionId || '');
    const nextWorkspace = String(workspace || '');
    if (!sessionId || !nextWorkspace || !Array.isArray(state.sessions)) {
        return;
    }
    let changed = false;
    const sessions = state.sessions.map(session => {
        if (String(session?.id || '') !== sessionId) {
            return session;
        }
        if (String(session?.workspace || '') === nextWorkspace) {
            return session;
        }
        changed = true;
        const projectKey = String(session?.projectKey || '').trim();
        const nextKey = projectKey.startsWith('workspace:') || (!projectKey && !session.projectId)
            ? `workspace:${nextWorkspace}`
            : projectKey;
        return { ...session, workspace: nextWorkspace, projectKey: nextKey };
    });
    if (changed) {
        state.sessions = sessions;
    }
}

/** Persist browser workspace switches (`/cd`, worktree enter) on the gateway session. */
export function bindAgentWebWorkspaceSync(state: AgentWebWorkspaceSyncState, rpc: AgentWebWorkspaceRpc): void {
    state.workspaceSwitchAction = async (workspace: string) => {
        const next = String(workspace || '').trim();
        if (!next) {
            return;
        }
        const result = await rpc.request('session.set_workspace', {
            sessionId: state.sessionId,
            workspace: next
        });
        const applied = String(result?.workspace || next);
        updateAgentWebSessionWorkspace(state, applied);
    };
}
