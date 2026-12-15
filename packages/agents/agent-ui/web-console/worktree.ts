import { bindAgentWebWorkspaceSync, updateAgentWebSessionWorkspace } from './workspace-sync';

export interface AgentWebWorktreeRpc {
    request(method: string, params?: any): Promise<any>;
}

export interface AgentWebWorktreeState {
    workspace: string;
    sessionId: string;
    sessions?: Array<{ id?: string; workspace?: string; projectId?: string; projectKey?: string }>;
    setWorkspace(workspace: string): void;
    worktreeCommand?: (request: any) => Promise<any>;
    workspaceSwitchAction?: (workspace: string) => Promise<void> | void;
}

/**
 * Browser `/worktree` command backed by the gateway worktree RPCs (same
 * `WorktreeManager` the terminal uses). Creating a worktree switches both the
 * gateway session workspace and the browser console workspace.
 */
export function bindAgentWebWorktree(state: AgentWebWorktreeState, rpc: AgentWebWorktreeRpc): void {
    bindAgentWebWorkspaceSync(state, rpc);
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
            updateAgentWebSessionWorkspace(state, createdPath);
            state.setWorkspace(createdPath);
        }
        return {
            action: 'create' as const,
            ...(createdPath ? { path: createdPath } : {}),
            ...(result?.branch ? { branch: String(result.branch) } : {})
        };
    };
}
