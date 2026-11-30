import { AppRpcError } from '../contracts/AppRpc';
import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { optionalSessionId, requireSessionId, requireString } from './request-helpers';

interface MemoryRpcHost {
    memory: { getAll(sessionId: string): Promise<any[]> };
    sessions: { listSessionIds(): Promise<string[]>; get(sessionId: string): Promise<any> };
    owners: { listOwned(ids: string[], principalId?: string): Promise<string[]> };
    runtime: { putMemory(sessionId: string, key: string, value: string, scope: 'session' | 'global'): Promise<any>; searchMemory(sessionId: string, query: string): Promise<any> };
    projectMemory?: any;
    ensureSessionAccess(sessionId: string, context: any, options?: { createIfMissing?: boolean }): Promise<void>;
}

export async function listMemory(host: MemoryRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = optionalSessionId(params);
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context);
        return host.memory.getAll(sessionId);
    }
    const allIds = await host.sessions.listSessionIds();
    const ids = context.principalId
        ? await host.owners.listOwned(allIds, context.principalId)
        : allIds;
    const records = await Promise.all(ids.map(id => host.memory.getAll(id)));
    return records.flat();
}

export async function putMemory(host: MemoryRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    const key = requireString(params?.key, 'memory.put key');
    const value = requireString(params?.value, 'memory.put value');
    await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
    return host.runtime.putMemory(sessionId, key, value, 'session');
}

export async function searchMemory(host: MemoryRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    const query = requireString(params?.query, 'memory.search query');
    await host.ensureSessionAccess(sessionId, context);
    return host.runtime.searchMemory(sessionId, query);
}

export async function listProjectMemory(host: MemoryRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const projectId = await resolveProjectMemoryId(host, params, context);
    return host.projectMemory ? host.projectMemory.list(projectId) : [];
}

export async function addProjectMemory(host: MemoryRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const projectId = await resolveProjectMemoryId(host, params, context);
    if (!host.projectMemory) throw new AppRpcError(-32601, 'Project memory is unavailable');
    return host.projectMemory.add({
        projectId,
        key: requireString(params?.key, 'project_memory.add key'),
        value: requireString(params?.value, 'project_memory.add value'),
        ttlMs: params?.ttlMs == null ? undefined : Number(params.ttlMs),
        conflict: params?.conflict
    });
}

export async function removeProjectMemory(host: MemoryRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const projectId = await resolveProjectMemoryId(host, params, context);
    if (!host.projectMemory) return { removed: 0 };
    return { removed: await host.projectMemory.remove(projectId, requireString(params?.target, 'project_memory.remove target')) };
}

async function resolveProjectMemoryId(host: MemoryRpcHost, params: any, context: AppRpcRequestContext): Promise<string> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const state = await host.sessions.get(sessionId);
    const projectId = String(state.projectId || state.workspace || '').trim();
    if (!projectId) throw new AppRpcError(-32602, 'Project memory requires a session project or workspace');
    return projectId;
}
