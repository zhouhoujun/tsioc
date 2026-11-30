import { AppRpcError } from '../contracts/AppRpc';
import type { AppRpcRequestContext } from '../contracts/AppRpc';
import type { CloudTaskQueue } from '../cloud/CloudTaskQueue';

interface CloudRpcHost {
    cloudTasks?: CloudTaskQueue;
    uuid: { generate(): string };
    sessionHandler: { track(sessionId: string): void };
    ensureSessionAccess(sessionId: string, context: any, options?: { createIfMissing?: boolean }): Promise<void>;
    setSessionWorkspace(sessionId: string): Promise<void>;
}

function queue(host: CloudRpcHost): CloudTaskQueue {
    if (!host.cloudTasks) throw new AppRpcError(-32000, 'Cloud task queue is unavailable.');
    return host.cloudTasks;
}

function principal(context: AppRpcRequestContext): string {
    return String(context.principalId || 'anonymous');
}

export async function submitCloudTask(host: CloudRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const prompt = typeof params?.prompt === 'string' ? params.prompt.trim() : '';
    if (!prompt) throw new AppRpcError(-32602, 'cloud.task.submit requires prompt.');
    const principalId = principal(context);
    const source = optionalSource(params?.source) || 'api';
    const externalId = optionalExternalId(params?.externalId);
    const existing = externalId ? queue(host).findExternal(principalId, source, externalId) : undefined;
    if (existing) return { task: existing, deduplicated: true };
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim()
        ? params.sessionId.trim()
        : `cloud-${host.uuid.generate()}`;
    await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
    const task = queue(host).submit({
        principalId,
        prompt,
        sessionId,
        profile: optionalProfile(params?.profile),
        source,
        externalId,
        metadata: optionalMetadata(params?.metadata)
    });
    host.sessionHandler.track(task.sessionId);
    await host.setSessionWorkspace(task.sessionId);
    return { task };
}

export function listCloudTasks(host: CloudRpcHost, context: AppRpcRequestContext): any {
    return { tasks: queue(host).list(principal(context)) };
}

export function getCloudTask(host: CloudRpcHost, params: any, context: AppRpcRequestContext): any {
    const taskId = requireTaskId(params);
    const task = queue(host).get(taskId, principal(context));
    if (!task) throw new AppRpcError(-32004, `Cloud task "${taskId}" was not found.`);
    return { task };
}

export async function cancelCloudTask(host: CloudRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const taskId = requireTaskId(params);
    const task = await queue(host).cancel(taskId, principal(context));
    if (!task) throw new AppRpcError(-32004, `Cloud task "${taskId}" was not found.`);
    return { task };
}

export function applyCloudTask(host: CloudRpcHost, params: any, context: AppRpcRequestContext): any {
    const taskId = requireTaskId(params);
    const q = queue(host);
    const existing = q.get(taskId, principal(context));
    if (!existing) throw new AppRpcError(-32004, `Cloud task "${taskId}" was not found.`);
    if (existing.status !== 'completed') {
        throw new AppRpcError(-32009, `Cloud task "${taskId}" is ${existing.status}, not completed.`);
    }
    return { task: q.apply(taskId, principal(context)) };
}

function requireTaskId(params: any): string {
    const taskId = String(params?.taskId || '').trim();
    if (!taskId) throw new AppRpcError(-32602, 'cloud taskId is required.');
    return taskId;
}

function optionalSource(value: any): string | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    const source = String(value).trim().toLowerCase();
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(source)) {
        throw new AppRpcError(-32602, 'cloud task source must be a lowercase identifier up to 32 characters.');
    }
    return source;
}

function optionalExternalId(value: any): string | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    const externalId = String(value).trim();
    if (!externalId || externalId.length > 256) {
        throw new AppRpcError(-32602, 'cloud task externalId must be between 1 and 256 characters.');
    }
    return externalId;
}

function optionalMetadata(value: any): Record<string, string> | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'object' || Array.isArray(value)) {
        throw new AppRpcError(-32602, 'cloud task metadata must be an object.');
    }
    const entries = Object.entries(value);
    if (entries.length > 20) throw new AppRpcError(-32602, 'cloud task metadata supports at most 20 entries.');
    const metadata: Record<string, string> = {};
    for (const [key, entry] of entries) {
        const normalizedKey = String(key).trim();
        const normalizedValue = typeof entry === 'string' ? entry.trim() : '';
        if (!normalizedKey || normalizedKey.length > 64 || !normalizedValue || normalizedValue.length > 512) {
            throw new AppRpcError(-32602, 'cloud task metadata keys and string values exceed allowed bounds.');
        }
        metadata[normalizedKey] = normalizedValue;
    }
    return metadata;
}

function optionalProfile(value: any): string | undefined {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
