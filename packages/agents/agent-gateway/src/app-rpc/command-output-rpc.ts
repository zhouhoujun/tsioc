import {
    AgentConsoleCommandOutputHistoryEntry,
    CommandOutputQuery,
    MemoryCommandOutputStore,
    redactCommandOutputEntry
} from '@tsdi/agent';
import { AppRpcError } from '../contracts/AppRpc';
import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { resolveHistoryPrincipalId } from './model-profile';
import { requireSessionId, requireString } from './request-helpers';

interface CommandOutputRpcHost {
    memory: any;
    runtime: any;
    options: { policy?: any };
    sessionHandler: { track(sessionId: string): void };
    ensureSessionAccess(sessionId: string, context: any, options?: { createIfMissing?: boolean }): Promise<void>;
    resolveHistoryRequestWorkspace(params: any): string;
    setSessionWorkspace(sessionId: string): Promise<void>;
}

export function createCommandOutputRecordId(workspace: string, principalId: string, sessionId: string): string {
    return `agent-ui:console-command-output:${encodeURIComponent(principalId)}:${encodeURIComponent(workspace)}:${encodeURIComponent(sessionId)}`;
}

function createCommandOutputStore(host: CommandOutputRpcHost, params: any, context: AppRpcRequestContext, sessionId: string): MemoryCommandOutputStore {
    const workspace = host.resolveHistoryRequestWorkspace(params);
    const principalId = resolveHistoryPrincipalId(context);
    return new MemoryCommandOutputStore(host.memory, createCommandOutputRecordId(workspace, principalId, sessionId), undefined, host.options.policy);
}

function redact(entry: AgentConsoleCommandOutputHistoryEntry): AgentConsoleCommandOutputHistoryEntry {
    return redactCommandOutputEntry(entry);
}

export async function listCommandOutput(host: CommandOutputRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const store = createCommandOutputStore(host, params, context, sessionId);
    const query: CommandOutputQuery = {
        sessionId,
        filter: typeof params?.filter === 'string' && params.filter.trim() ? params.filter.trim() : undefined,
        cursor: typeof params?.cursor === 'string' && params.cursor ? params.cursor : undefined,
        limit: typeof params?.limit === 'number' && Number.isFinite(params.limit) ? params.limit : undefined
    };
    const page = await store.list(query);
    return {
        items: page.items.map(entry => redact(entry)),
        nextCursor: page.nextCursor,
        total: page.total
    };
}

export async function appendCommandOutput(host: CommandOutputRpcHost, params: any, context: AppRpcRequestContext): Promise<{ id: string }> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
    const raw = params?.entry;
    if (!raw || typeof raw !== 'object') throw new AppRpcError(-32602, 'command_output.append: entry is required');
    const id = requireString(raw.id, 'entry.id');
    const command = requireString(raw.command, 'entry.command');
    const entry: AgentConsoleCommandOutputHistoryEntry = redact({
        id,
        command,
        text: String(raw.text || ''),
        ts: Number(raw.ts) || Date.now(),
        kind: raw.kind === 'error' || raw.kind === 'notice' ? raw.kind : 'result',
        requestId: raw.requestId ? String(raw.requestId) : undefined,
        argsSummary: raw.argsSummary ? String(raw.argsSummary) : undefined,
        status: raw.status,
        durationMs: Number.isFinite(raw.durationMs) ? Number(raw.durationMs) : undefined,
        sessionId,
        source: 'rpc'
    });
    await createCommandOutputStore(host, params, context, sessionId).append(entry);
    return { id };
}

export async function getCommandOutput(host: CommandOutputRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const id = requireString(params?.id, 'id');
    const store = createCommandOutputStore(host, params, context, sessionId);
    const entry = await store.get(id, sessionId);
    return entry ? redact(entry) : null;
}

export async function clearCommandOutput(host: CommandOutputRpcHost, params: any, context: AppRpcRequestContext): Promise<{ removed: number }> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const store = createCommandOutputStore(host, params, context, sessionId);
    const removed = await store.clear(sessionId, { all: params?.all === true });
    return { removed };
}

export async function replayCommandOutput(host: CommandOutputRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const id = requireString(params?.id, 'id');
    const store = createCommandOutputStore(host, params, context, sessionId);
    const entry = await store.get(id, sessionId);
    if (!entry || !String(entry.command || '').trim()) {
        throw new AppRpcError(-32602, `command_output.replay: entry '${id}' has no command to replay`);
    }
    await host.setSessionWorkspace(sessionId);
    host.sessionHandler.track(sessionId);
    const turn = await host.runtime.runTurn(sessionId, entry.command.trim(), context.principalId, undefined, undefined, undefined);
    const messages = await host.runtime.getMessages(sessionId);
    return {
        sessionId,
        runId: turn.message?.id ?? null,
        message: messages[messages.length - 1] ?? null
    };
}
