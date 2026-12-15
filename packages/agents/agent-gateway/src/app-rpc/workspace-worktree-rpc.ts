import * as path from 'path';
import { WorktreeManager } from '@tsdi/agent';
import { AppRpcError, type AppRpcRequestContext } from '../contracts/AppRpc';
import { requireString } from './request-helpers';
import { listHostWorkspaceRoots, matchWorkspaceRoot } from './workspace-roots';

/** Host subset needed by the workspace worktree RPCs. */
export interface WorkspaceWorktreeRpcHost {
    options?: { workspaceRoots?: string[] };
    resolveWorkspace(): string;
    ensureSessionAccess?(sessionId: string, context: AppRpcRequestContext): Promise<void>;
    setSessionWorkspace?(sessionId: string, workspace: string): Promise<void>;
}

function resolveWorktreeWorkspace(host: WorkspaceWorktreeRpcHost, params: any): string {
    const requested = typeof params?.workspace === 'string' && params.workspace.trim()
        ? path.resolve(params.workspace)
        : '';
    if (requested) {
        if (!matchWorkspaceRoot(requested, listHostWorkspaceRoots(host))) {
            throw new AppRpcError(-32602, `Workspace '${requested}' is not allowed by this gateway. Start it with --allow-workspace to enable it.`);
        }
        return requested;
    }
    const fallback = String(host.resolveWorkspace() || '').trim();
    if (!fallback) {
        throw new AppRpcError(-32603, 'The gateway has no workspace configured.');
    }
    return path.resolve(fallback);
}

export async function listWorkspaceWorktrees(host: WorkspaceWorktreeRpcHost, params: any): Promise<any> {
    const workspace = resolveWorktreeWorkspace(host, params);
    const items = await new WorktreeManager(workspace).list();
    return { items };
}

export async function createWorkspaceWorktree(
    host: WorkspaceWorktreeRpcHost,
    params: any,
    context: AppRpcRequestContext
): Promise<any> {
    const workspace = resolveWorktreeWorkspace(host, params);
    const name = requireString(params?.name, 'name');
    const created = await new WorktreeManager(workspace).create(name);
    const sessionId = typeof params?.sessionId === 'string' ? params.sessionId.trim() : '';
    if (sessionId && params?.activate !== false) {
        await host.ensureSessionAccess?.(sessionId, context);
        await host.setSessionWorkspace?.(sessionId, created.path);
    }
    return { action: 'create', path: created.path, branch: created.branch };
}

export async function mergeWorkspaceWorktree(host: WorkspaceWorktreeRpcHost, params: any): Promise<any> {
    const workspace = resolveWorktreeWorkspace(host, params);
    const name = requireString(params?.name, 'name');
    await new WorktreeManager(workspace).merge(name);
    return { action: 'merge' };
}

export async function removeWorkspaceWorktree(host: WorkspaceWorktreeRpcHost, params: any): Promise<any> {
    const workspace = resolveWorktreeWorkspace(host, params);
    const name = requireString(params?.name, 'name');
    await new WorktreeManager(workspace).remove(name, params?.force === true);
    return { action: 'remove' };
}
