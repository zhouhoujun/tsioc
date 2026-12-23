
export interface WebWorktreeRpc {
    request(method: string, params?: any): Promise<any>;
}

export interface WebWorktreeState {
    workspace: string;
    sessionId: string;
    sessions?: Array<{ id?: string; workspace?: string; projectId?: string; projectKey?: string }>;
    setWorkspace(workspace: string): void;
    worktreeCommand?: (request: any) => Promise<any>;
    workspaceSwitchAction?: (workspace: string) => Promise<void> | void;
}

export interface WebWorkspaceSessionEntry {
    id?: string;
    workspace?: string;
    projectId?: string;
    projectKey?: string;
}

export interface WebWorkspaceSyncState {
    sessionId: string;
    workspace: string;
    sessions?: WebWorkspaceSessionEntry[];
    setWorkspace(workspace: string): void;
    workspaceSwitchAction?: (workspace: string) => Promise<void> | void;
}

/** Keep the local session catalog in step with a workspace switch. */
export function updateWebSessionWorkspace(state: WebWorkspaceSyncState, workspace: string): void {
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
export function bindWebWorkspaceSync(state: WebWorkspaceSyncState, rpc: WebWorktreeRpc): void {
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
        updateWebSessionWorkspace(state, applied);
    };
}

/**
 * Browser `/worktree` command backed by the gateway worktree RPCs (same
 * `WorktreeManager` the terminal uses). Creating a worktree switches both the
 * gateway session workspace and the browser console workspace.
 */
export function bindWebWorktree(state: WebWorktreeState, rpc: WebWorktreeRpc): void {
    bindWebWorkspaceSync(state, rpc);
    state.worktreeCommand = async (request: any) => {
        const workspace = state.workspace;
        if (request?.action === 'list') {
            const result = await rpc.request('workspace.worktree.list', { workspace });
            return { action: 'list' as const, items: Array.isArray(result?.items) ? result.items : [] };
        }
        if (request?.action === 'merge') {
            await rpc.request('workspace.worktree.merge', { workspace, name: request?.name ?? '' });
            return { action: 'merge' as const };
        }
        if (request?.action === 'remove') {
            await rpc.request('workspace.worktree.remove', { workspace, name: request?.name ?? '', force: request?.force === true });
            return { action: 'remove' as const };
        }
        const result = await rpc.request('workspace.worktree.create', {
            workspace,
            name: request?.name ?? '',
            activate: request?.activate !== false,
            sessionId: state.sessionId
        });
        const createdPath = result?.path ? String(result.path) : undefined;
        if (request?.activate !== false && createdPath) {
            updateWebSessionWorkspace(state, createdPath);
            state.setWorkspace(createdPath);
        }
        return {
            action: 'create' as const,
            ...(createdPath ? { path: createdPath } : {}),
            ...(result?.branch ? { branch: String(result.branch) } : {})
        };
    };
}
