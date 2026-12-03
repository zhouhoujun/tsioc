import * as path from 'path';
import { AppRpcError } from '../contracts/AppRpc';
import { collectWorkspaceRoots, matchWorkspaceRoot } from './workspace-roots';

interface WorkspaceSessionHost {
    resolveWorkspace(): string;
    options?: { workspaceRoots?: string[] };
    sessions: {
        get(sessionId: string): Promise<{ workspace?: string }>;
        setWorkspace(sessionId: string, workspace: string): Promise<void>;
    };
}

export function listHostWorkspaceRoots(host: WorkspaceSessionHost): string[] {
    return collectWorkspaceRoots(host.resolveWorkspace(), host.options?.workspaceRoots);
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
    const workspace = allowed || existing || host.resolveWorkspace();
    if (!workspace) {
        return;
    }
    if (state.workspace === workspace) {
        return;
    }
    await host.sessions.setWorkspace(sessionId, workspace);
}
