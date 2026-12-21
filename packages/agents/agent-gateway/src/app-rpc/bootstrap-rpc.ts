import { defaultAgentOptions, normalizeAgentWorkspaceIdentity } from '@tsdi/agent';
import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { resolveHistoryPrincipalId, resolveHistoryPrincipalIds, resolveModelProfile } from './model-profile';
import {
    CONSOLE_INPUT_HISTORY_KEY,
    createConsoleInputHistoryRecordId,
    listConsoleInputHistoryRecords,
    mergeConsoleInputHistoryEntries,
    normalizeInputHistoryEntries,
    parseInputHistoryEntries
} from './input-history';
import { createCommandOutputRecordId } from './command-output-rpc';
import { optionalSessionId, requireSessionId, requireString } from './request-helpers';

interface BootstrapRpcHost {
    uuid: { generate(): string };
    options: any;
    sessions: any;
    owners: { create(sessionId: string, principalId?: string): Promise<any>; listOwned(ids: string[], principalId?: string): Promise<string[]> };
    sessionHandler: { track(sessionId: string): void };
    runtime: any;
    memory: any;
    ensureSessionAccess(sessionId: string, context: any, options?: { createIfMissing?: boolean }): Promise<void>;
    setSessionWorkspace(sessionId: string, workspace?: string): Promise<void>;
    resolveWorkspace(): string;
    resolveHistoryRequestWorkspace(params: any): string;
}

export async function createSession(host: BootstrapRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    // CLI-compatible generated IDs: no '-' characters. They can be passed
    // back verbatim as `--session <id>` across shells and transports.
    const requested = typeof params?.sessionId === 'string' && params.sessionId.trim()
        ? params.sessionId.trim()
        : `chat${host.uuid.generate().replace(/-/g, '')}`;
    await host.ensureSessionAccess(requested, context, { createIfMissing: true });
    host.sessionHandler.track(requested);
    await host.setSessionWorkspace(requested, typeof params?.workspace === 'string' ? params.workspace : undefined);
    const state = await host.sessions.get(requested);
    // Create a MemoryCommandOutputStore recordId for this session, keyed by
    // workspace:principal:session. The scheme matches the command_output.* handlers
    // so that the browser (or any host) can create a matching
    // MemoryCommandOutputStore and persist history that survives session restarts
    // and cross-session access.
    const workspace = state.workspace || host.resolveWorkspace();
    const principalId = resolveHistoryPrincipalId(context);
    const sessionRecordId = createCommandOutputRecordId(workspace, principalId, requested);
    // Store the recordId on the session state so downstream consumers can create
    // a matching store; the gateway also retains it in case it needs to persist
    // records through the RPC handlers.
    // @ts-ignore — property will be set dynamically
    state.commandOutputRecordId = sessionRecordId;
    return {
        sessionId: requested,
        createdAt: state.createdAt,
        updatedAt: state.updatedAt,
        workspace: state.workspace,
        commandOutputRecordId: sessionRecordId
    };
}

export async function createGoal(host: BootstrapRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
    return host.runtime.createGoal({
        title: requireString(params?.title, 'goal title'),
        objective: requireString(params?.objective, 'goal objective'),
        successCriteria: Array.isArray(params?.successCriteria) ? params.successCriteria.map(String) : []
    }, sessionId);
}

export async function getGoal(host: BootstrapRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return params?.goalId ? host.runtime.getGoal(String(params.goalId)) : host.runtime.getSessionGoal(sessionId);
}

export async function linkGoal(host: BootstrapRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
    await host.runtime.linkSessionGoal(sessionId, params?.goalId ? String(params.goalId) : undefined);
    return { linked: true, sessionId, goalId: params?.goalId };
}

export async function updateGoalStatus(host: BootstrapRpcHost, params: any, context: AppRpcRequestContext, status: 'active' | 'paused' | 'completed'): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const linked = await host.runtime.getSessionGoal(sessionId);
    const goalId = String(params?.goalId || linked?.id || '').trim();
    if (!goalId) throw new Error('No goal linked to this session.');
    return host.runtime.updateGoal(goalId, { status });
}

export async function clearGoal(host: BootstrapRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const linked = await host.runtime.getSessionGoal(sessionId);
    await host.runtime.linkSessionGoal(sessionId, undefined);
    return { cleared: !!linked, sessionId, goalId: linked?.id };
}

export async function forkSession(host: BootstrapRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sourceId = requireSessionId(params);
    await host.ensureSessionAccess(sourceId, context);
    const state = await host.sessions.fork(sourceId, params?.messageId, params?.forkSessionId);
    await host.owners.create(state.sessionId, context.principalId);
    host.sessionHandler.track(state.sessionId);
    return { sessionId: state.sessionId, sourceSessionId: sourceId, messageCount: state.messages.length };
}

export async function getAppState(host: BootstrapRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const workspace = host.resolveWorkspace();
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim()
        ? params.sessionId.trim()
        : await resolveAppStateSessionId(host);
    await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
    host.sessionHandler.track(sessionId);
    await host.setSessionWorkspace(sessionId);
    const state = await host.sessions.get(sessionId);
    let execution: any;
    if (typeof host.runtime.getSessionExecutionState === 'function') {
        try {
            execution = await host.runtime.getSessionExecutionState(sessionId);
        } catch {
            execution = undefined;
        }
    }

    return {
        sessionId,
        workspace,
        title: host.options.ui?.title || defaultAgentOptions.ui?.title || '',
        provider: host.options.model?.provider || '',
        model: host.options.model?.model || '',
        modelProfile: resolveModelProfile(host.options.model),
        createdAt: state.createdAt,
        updatedAt: state.updatedAt,
        ...(execution ? { execution } : {})
    };
}

async function resolveAppStateSessionId(host: BootstrapRpcHost): Promise<string> {
    // Contract: only an explicit --session resumes history; otherwise start fresh.
    const bootstrapSessionId = String(host.options.bootstrapTurn?.sessionId || '').trim();
    if (bootstrapSessionId) {
        return bootstrapSessionId;
    }
    return `chat${host.uuid.generate().replace(/-/g, '')}`;
}

export async function getInputHistory(host: BootstrapRpcHost, params: any, context: AppRpcRequestContext): Promise<string[]> {
    const workspace = host.resolveHistoryRequestWorkspace(params);
    const principalIds = resolveHistoryPrincipalIds(context);
    const records = listConsoleInputHistoryRecords(await host.memory.getAll(undefined), workspace, principalIds);
    const cached = records.map((record: any) => parseInputHistoryEntries(record.value));
    const sessionEntries = await listWorkspaceUserInputHistory(host, workspace, principalIds);
    return mergeConsoleInputHistoryEntries([...cached, sessionEntries]);
}

async function listWorkspaceUserInputHistory(host: BootstrapRpcHost, workspace: string, principalIds: string[]): Promise<string[]> {
    const workspaceKey = normalizeAgentWorkspaceIdentity(workspace);
    const projects = await host.sessions.listProjects();
    const sessionIds = projects
        .filter((project: any) => normalizeAgentWorkspaceIdentity(project.workspace) === workspaceKey)
        .flatMap((project: any) => project.sessionIds || []);
    const ownedGroups = await Promise.all(principalIds.map(principalId => host.owners.listOwned(sessionIds, principalId)));
    const ownedSessionIds = Array.from(new Set<string>(ownedGroups.flat()));
    const messages = await host.sessions.listUserMessages(ownedSessionIds);
    return messages
        .map((message: any) => ({
            value: String(message.content || '').trim(),
            createdAt: Number(message.createdAt || 0)
        }))
        .filter((entry: any) => !!entry.value && !entry.value.startsWith('/'))
        .sort((left: any, right: any) => right.createdAt - left.createdAt)
        .map((entry: any) => entry.value);
}

export async function putInputHistory(host: BootstrapRpcHost, params: any, context: AppRpcRequestContext): Promise<{ workspace: string; entries: string[] }> {
    const workspace = host.resolveHistoryRequestWorkspace(params);
    const sessionId = optionalSessionId(params);
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
        host.sessionHandler.track(sessionId);
    }
    const principalId = resolveHistoryPrincipalId(context);
    const entries = normalizeInputHistoryEntries(params?.entries);
    // One record per workspace/principal: per-session records grew with the
    // workspace (105 records / 1.6 MB) and slowed every plan lookup.
    const records = await host.memory.getAll(undefined);
    // `local-system` also adopts legacy `anonymous` records.
    const previous = listConsoleInputHistoryRecords(records, workspace, resolveHistoryPrincipalIds(context));
    const merged = mergeConsoleInputHistoryEntries([
        entries,
        ...previous.map((record: any) => parseInputHistoryEntries(record.value))
    ]);
    const id = createConsoleInputHistoryRecordId(workspace, principalId);
    // Absorb legacy per-session records.
    for (const record of previous) {
        if (record?.id && record.id !== id) await host.memory.delete(record.id, undefined, 'global');
    }
    await host.memory.delete(id, undefined, 'global');
    await host.memory.put({
        id,
        key: CONSOLE_INPUT_HISTORY_KEY,
        value: JSON.stringify(merged),
        scope: 'global',
        namespace: 'agent-ui',
        category: 'workspace',
        metadata: {
            workspace,
            principalId,
            kind: 'console-input-history'
        },
        createdAt: previous.find((record: any) => record?.id === id)?.createdAt || Date.now(),
        updatedAt: Date.now()
    });
    return { workspace, entries: merged };
}
