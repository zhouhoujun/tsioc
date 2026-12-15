import * as path from 'path';
import { AppRpcError, type AppRpcRequestContext } from '../contracts/AppRpc';
import { requireSessionId, requireString } from './request-helpers';
import { listHostWorkspaceRoots, matchWorkspaceRoot } from './workspace-roots';

interface WorkspaceSessionHost {
    resolveWorkspace(): string;
    options?: { workspaceRoots?: string[] };
    sessions: {
        get(sessionId: string): Promise<{ workspace?: string }>;
        setWorkspace(sessionId: string, workspace: string): Promise<void>;
    };
}

export { listHostWorkspaceRoots };

interface WorkspaceSessionRpcHost {
    ensureSessionAccess?(sessionId: string, context: AppRpcRequestContext): Promise<void>;
    setSessionWorkspace?(sessionId: string, requested?: string): Promise<void>;
    sessions: {
        get(sessionId: string): Promise<{ workspace?: string }>;
    };
}

/** Point a session at an allowed workspace, or the gateway default when omitted. */
export async function applySessionWorkspace(host: WorkspaceSessionHost, sessionId: string, requested?: string): Promise<void> {
    const roots = listHostWorkspaceRoots(host);
    const allowed = requested ? matchWorkspaceRoot(requested, roots) : undefined;
    if (requested && !allowed) {
        throw new AppRpcError(-32602, `Workspace '${requested}' is not allowed by this gateway. Start it with --allow-workspace to enable it.`);
    }
    const state = await host.sessions.get(sessionId);
    // Turns without an explicit workspace keep an already-allowed session
    // workspace (multi-workspace sessions must not snap back to the default).
    const existing = !requested && state.workspace && matchWorkspaceRoot(state.workspace, roots)
        ? path.resolve(state.workspace)
        : undefined;
    // An explicit request may be the root itself or a subdirectory inside an
    // allowed root (worktrees, nested projects): keep the requested path.
    const workspace = requested ? path.resolve(requested) : existing || host.resolveWorkspace();
    if (!workspace) {
        return;
    }
    if (state.workspace === workspace) {
        return;
    }
    await host.sessions.setWorkspace(sessionId, workspace);
}

/** Workspace-scoped RPC so browser `/cd` and worktree switches persist on the gateway session. */
export async function setSessionWorkspaceFromRpc(
    host: WorkspaceSessionRpcHost,
    params: any,
    context: AppRpcRequestContext
): Promise<{ updated: true; sessionId: string; workspace: string }> {
    const sessionId = requireSessionId(params);
    const requested = requireString(params?.workspace, 'workspace');
    if (!path.isAbsolute(requested)) {
        throw new AppRpcError(-32602, 'The workspace path must be absolute.');
    }
    await host.ensureSessionAccess?.(sessionId, context);
    await host.setSessionWorkspace?.(sessionId, requested);
    const state = await host.sessions.get(sessionId);
    return { updated: true, sessionId, workspace: String(state?.workspace || path.resolve(requested)) };
}
