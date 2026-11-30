import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { AppRpcError } from '../contracts/AppRpc';
import type { BackgroundTaskPageOptions } from '@tsdi/agent';
import { collectDelegationSessionIds } from '@tsdi/agent';
import { optionalSessionId, requireSessionId, requireString } from './request-helpers';

interface TasksRpcHost {
    backgroundTaskStore?: any;
    delegation?: any;
    tools: {
        getToolDefinition(name: string, sessionId?: string): any;
        activateTool(sessionId: string, name: string): Promise<any>;
        invoke(name: string, input: any, sessionId: string, principalId?: string, workdir?: string): Promise<any>;
    };
    ensureSessionAccess(sessionId: string, context: any): Promise<void>;
    resolveWorkspace(): string | undefined;
}

export async function getCodingTask(host: TasksRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    const taskId = requireString(params?.taskId ?? params?.task_id, 'taskId');
    await host.ensureSessionAccess(sessionId, context);
    const output = await invokeCodingTask(host, sessionId, { action: 'get', task_id: taskId }, context);
    return { sessionId, task: output?.task ?? null };
}

export async function getCodingTaskDiff(host: TasksRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    const taskId = requireString(params?.taskId ?? params?.task_id, 'taskId');
    await host.ensureSessionAccess(sessionId, context);
    const output = await invokeCodingTask(host, sessionId, { action: 'get', task_id: taskId }, context);
    const task = output?.task;
    return {
        sessionId,
        taskId,
        executionMode: task?.result?.executionMode ?? task?.metadata?.executionMode ?? null,
        diff: task?.result?.diff ?? null,
        workers: Array.isArray(task?.result?.workers) ? task.result.workers : []
    };
}

export async function rollbackCodingTask(host: TasksRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    const taskId = requireString(params?.taskId ?? params?.task_id, 'taskId');
    await host.ensureSessionAccess(sessionId, context);
    const output = await invokeCodingTask(host, sessionId, { action: 'rollback', task_id: taskId }, context);
    return { sessionId, taskId, task: output?.task ?? null, rolledBack: output?.rolledBack === true };
}

export async function cancelCodingTask(host: TasksRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    const taskId = requireString(params?.taskId ?? params?.task_id, 'taskId');
    await host.ensureSessionAccess(sessionId, context);
    const output = await invokeCodingTask(host, sessionId, { action: 'cancel', task_id: taskId }, context);
    return { sessionId, taskId, task: output?.task ?? null, cancelled: output?.cancelled === true };
}

export async function retryFailedCodingTask(host: TasksRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    const taskId = requireString(params?.taskId ?? params?.task_id, 'taskId');
    await host.ensureSessionAccess(sessionId, context);
    const output = await invokeCodingTask(host, sessionId, { action: 'retry_failed', task_id: taskId }, context);
    return { sessionId, taskId, task: output?.task ?? null, retried: output?.ran === true };
}

export async function listBackgroundTasks(host: TasksRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = optionalSessionId(params);
    const delegationRoot = typeof params?.delegationRoot === 'string' && params.delegationRoot.trim() ? params.delegationRoot.trim() : undefined;
    if (!sessionId && !delegationRoot) {
        throw new AppRpcError(-32602, 'Invalid params: provide either sessionId or delegationRoot');
    }
    if (!host.backgroundTaskStore) {
        return sessionId
            ? { sessionId, items: [], hasMore: false }
            : { delegationRoot, sessionIds: [], items: [], hasMore: false };
    }
    const pageOptions: BackgroundTaskPageOptions = {};
    if (typeof params?.cursor === 'string' && params.cursor) pageOptions.cursor = params.cursor;
    if (params?.limit !== undefined && params.limit !== null && params.limit !== '') pageOptions.limit = params.limit;
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context);
        const page = await host.backgroundTaskStore.pageBySession(sessionId, pageOptions);
        return { sessionId, items: page.items, ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}), hasMore: page.hasMore };
    }
    const root = delegationRoot as string;
    await host.ensureSessionAccess(root, context);
    const tree = await host.delegation?.tree(root);
    const sessionIds = tree ? collectDelegationSessionIds(tree) : [root];
    const page = await host.backgroundTaskStore.pageBySessions(sessionIds, pageOptions);
    return { delegationRoot: root, sessionIds, items: page.items, ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}), hasMore: page.hasMore };
}

export async function getBackgroundTask(host: TasksRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const taskId = requireString(params?.taskId ?? params?.task_id, 'taskId');
    if (!host.backgroundTaskStore) throw new AppRpcError(-32004, `Background task "${taskId}" was not found.`);
    const task = await host.backgroundTaskStore.get(taskId);
    if (!task) throw new AppRpcError(-32004, `Background task "${taskId}" was not found.`);
    await host.ensureSessionAccess(task.sessionId, context);
    return { taskId, task };
}

export async function cancelBackgroundTasks(host: TasksRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const raw = params?.taskIds;
    if (!Array.isArray(raw) || !raw.length) throw new AppRpcError(-32602, 'Invalid params: taskIds must be a non-empty array');
    const taskIds = Array.from(new Set<string>(
        raw.filter((id: unknown) => typeof id === 'string' && id.trim()).map((id: string) => id.trim())
    ));
    if (!taskIds.length) throw new AppRpcError(-32602, 'Invalid params: taskIds must be a non-empty array');
    if (!host.backgroundTaskStore) throw new AppRpcError(-32000, 'Background task history store is unavailable.');
    for (const taskId of taskIds) {
        const task = await host.backgroundTaskStore.get(taskId);
        if (!task) continue;
        await host.ensureSessionAccess(task.sessionId, context);
    }
    return { taskIds, cancelled: await host.backgroundTaskStore.batchCancel(taskIds) };
}

export async function invokeCodingTask(host: TasksRpcHost, sessionId: string, input: Record<string, any>, context: AppRpcRequestContext): Promise<any> {
    const definition = host.tools.getToolDefinition('coding_task', sessionId);
    if (!definition) throw new AppRpcError(-32004, 'coding_task tool is not available');
    if (definition.activation?.kind === 'deferred' && definition.activation?.scope === 'session') {
        await host.tools.activateTool(sessionId, 'coding_task');
    }
    const workspace = input?.action === 'list' ? host.resolveWorkspace() : undefined;
    return host.tools.invoke('coding_task', input, sessionId, context.principalId, workspace);
}
