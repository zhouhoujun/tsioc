import { AgentTurnCancelledError } from '@tsdi/agent';
import type { AppRpcRequest, AppRpcRequestContext, AppRpcTransportMessage } from '../contracts/AppRpc';
import type { GatewayEventRecord } from '../api/EventHandler';
import { ApprovalRequestedChunkFields, buildApprovalRequestedChunk } from './approval-chunk';
import { describeToolCompletedEvent, describeToolInvocationEvent } from './tool-event-content';
import { parseTurnMessage, requireTurnInput } from './request-helpers';
import { optionalAgent, optionalProfile } from './turn-rpc';

interface TurnStreamRpcHost {
    uuid: { generate(): string };
    events: { subscribe(sessionId: string, handler: (record: GatewayEventRecord) => void): () => void };
    runtime: any;
    sessionHandler: { track(sessionId: string): void };
    ensureSessionAccess(sessionId: string, context: any, options?: { createIfMissing?: boolean }): Promise<void>;
    setSessionWorkspace(sessionId: string): Promise<void>;
}

export async function* streamTurn(host: TurnStreamRpcHost, request: AppRpcRequest, context: AppRpcRequestContext): AsyncGenerator<AppRpcTransportMessage, void, void> {
    const params = request.params ?? {};
    const message = parseTurnMessage(params?.message);
    const input = requireTurnInput(params?.input, message, 'run.turn_stream input');
    const profile = optionalProfile(params?.profile);
    const agent = optionalAgent(params?.agent);
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim()
        ? params.sessionId.trim()
        : `rpc-${host.uuid.generate()}`;
    await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
    host.sessionHandler.track(sessionId);
    await host.setSessionWorkspace(sessionId);
    yield {
        jsonrpc: '2.0',
        method: 'run.turn_stream.chunk',
        params: {
            requestId: request.id ?? null,
            sessionId,
            chunkType: 'event',
            eventType: 'turn_started',
            label: 'state',
            status: 'running',
            content: 'Analyzing request'
        }
    };

    const pendingEvents: GatewayEventRecord[] = [];
    const unsubscribe = host.events.subscribe(sessionId, record => {
        if (record.type !== 'turn_started') {
            pendingEvents.push(record);
        }
    });

    try {
        for await (const chunk of host.runtime.runStreamingTurn(sessionId, input, context.principalId, message, profile, agent, typeof params?.workspace === 'string' && params.workspace.trim() ? params.workspace.trim() : undefined)) {
            yield* flushPendingStreamEvents(request.id ?? null, sessionId, pendingEvents);
            if (chunk.type === 'done') {
                continue;
            }
            yield {
                jsonrpc: '2.0',
                method: 'run.turn_stream.chunk',
                params: {
                    requestId: request.id ?? null,
                    sessionId,
                    chunkType: chunk.type,
                    content: chunk.content,
                    ...(chunk.toolCalls !== undefined ? { toolCalls: chunk.toolCalls } : {}),
                    ...(chunk.usage !== undefined ? { usage: chunk.usage } : {})
                }
            };
        }
        yield* flushPendingStreamEvents(request.id ?? null, sessionId, pendingEvents);
    } catch (error) {
        if (error instanceof AgentTurnCancelledError) {
            yield* flushPendingStreamEvents(request.id ?? null, sessionId, pendingEvents);
            if (request.id !== undefined) {
                yield {
                    jsonrpc: '2.0',
                    id: request.id,
                    result: {
                        sessionId,
                        cancelled: true
                    }
                };
            }
            return;
        }
        throw error;
    } finally {
        unsubscribe();
    }

    if (request.id === undefined) {
        return;
    }
    const messages = await host.runtime.getMessages(sessionId);
    yield {
        jsonrpc: '2.0',
        id: request.id ?? null,
        result: {
            sessionId,
            message: messages[messages.length - 1] ?? null
        }
    };
}

async function* flushPendingStreamEvents(
    requestId: string | number | null,
    sessionId: string,
    pendingEvents: GatewayEventRecord[]
): AsyncGenerator<AppRpcTransportMessage, void, void> {
    while (pendingEvents.length) {
        const record = pendingEvents.shift();
        if (!record) {
            continue;
        }
        const payload = toStreamEventChunk(requestId, sessionId, record);
        if (payload) {
            yield payload;
        }
    }
}

function toStreamEventChunk(
    requestId: string | number | null,
    sessionId: string,
    record: GatewayEventRecord
): AppRpcTransportMessage | null {
    const event = describeStreamEvent(record);
    if (!event) {
        return null;
    }
    const data = record.data || {};
    return {
        jsonrpc: '2.0',
        method: 'run.turn_stream.chunk',
        params: {
            requestId,
            sessionId,
            chunkType: 'event',
            ...event,
            ...(event.eventType === 'tool_completed' && data.receipt?.fileDiff ? { fileDiff: data.receipt.fileDiff } : {}),
            ...(Number.isFinite(Number(data?.receipt?.durationMs)) ? { durationMs: Number(data.receipt.durationMs) } : {}),
            ...(data.report ? { report: data.report } : {}),
            ...(data.diagnostics ? { diagnostics: data.diagnostics } : {}),
            ...(data.compensated ? { compensated: data.compensated } : {})
        }
    };
}

function describeStreamEvent(record: GatewayEventRecord): ({
    eventType: string;
    label: string;
    status: 'running' | 'success' | 'failed' | 'error';
    content: string;
    toolName?: string;
    toolCallId?: string;
    approvalId?: string;
} & ApprovalRequestedChunkFields) | null {
    const data = record.data || {};
    switch (record.type) {
        case 'turn_started':
            return {
                eventType: 'turn_started',
                label: 'state',
                status: 'running',
                content: 'Analyzing request'
            };
        case 'tool_invoked':
            return {
                eventType: 'tool_invoked',
                label: 'tool',
                status: 'running',
                toolName: String(data.toolName || ''),
                toolCallId: String(data?.receipt?.toolCallId || ''),
                content: describeToolInvocationEvent(data)
            };
        case 'tool_completed':
            return {
                eventType: 'tool_completed',
                label: 'tool',
                status: 'success',
                toolName: String(data.toolName || ''),
                toolCallId: String(data?.receipt?.toolCallId || ''),
                content: describeToolCompletedEvent(data)
            };
        case 'tool_failed':
            return {
                eventType: 'tool_failed',
                label: 'tool',
                status: 'error',
                toolName: String(data.toolName || ''),
                toolCallId: String(data?.receipt?.toolCallId || ''),
                content: `${data.toolName || 'tool'} failed${data.error ? `: ${data.error}` : ''}`
            };
        case 'tool_skipped':
            return {
                eventType: 'tool_skipped',
                label: 'tool',
                status: 'failed',
                toolName: String(data.toolName || ''),
                toolCallId: String(data?.receipt?.toolCallId || ''),
                content: `${data.toolName || 'tool'} skipped${data.reason ? `: ${data.reason}` : ''}`
            };
        case 'error':
            return {
                eventType: 'error',
                label: 'error',
                status: 'error',
                content: String(data.error || 'Unknown error')
            };
        case 'turn_cancelled':
            return {
                eventType: 'turn_cancelled',
                label: 'state',
                status: 'failed',
                content: 'Turn cancelled'
            };
        case 'turn_completed':
            return {
                eventType: 'turn_completed',
                label: 'state',
                status: 'success',
                content: 'Turn completed'
            };
        case 'background_task_started':
            return {
                eventType: 'background_task_started',
                label: 'tool',
                status: 'running',
                content: `Background task ${String(data?.taskId || '')} started${data?.goal ? `: ${String(data.goal).slice(0, 120)}` : ''}`
            };
        case 'background_task_completed':
            return {
                eventType: 'background_task_completed',
                label: 'tool',
                status: 'success',
                content: `Background task ${String(data?.taskId || '')} completed${data?.summary ? `: ${String(data.summary).slice(0, 120)}` : ''}`
            };
        case 'background_task_failed':
            return {
                eventType: 'background_task_failed',
                label: 'tool',
                status: 'error',
                content: `Background task ${String(data?.taskId || '')} failed: ${String(data?.error || 'unknown error')}`
            };
        case 'approval_requested':
            return buildApprovalRequestedChunk(data);
        case 'approval_completed':
            return {
                eventType: 'approval_completed',
                label: 'approval',
                status: data?.approved === true ? 'success' : 'failed',
                toolName: String(data?.request?.toolName || ''),
                content: `${data?.request?.toolName || 'tool'} ${data?.approved === true ? 'approved' : 'denied'}`
            };
        case 'approval_failed':
            return {
                eventType: 'approval_failed',
                label: 'approval',
                status: 'error',
                toolName: String(data?.request?.toolName || ''),
                content: `${data?.request?.toolName || 'tool'} approval failed: ${data?.error || 'unknown error'}`
            };
        case 'compensation':
            return {
                eventType: 'compensation',
                label: 'rollback',
                status: 'success',
                content: `Rolled back ${Number(data?.compensated || 0)} side-effecting tool call${Number(data?.compensated || 0) === 1 ? '' : 's'}`
            };
        case 'context_prepared':
            return {
                eventType: 'context_prepared',
                label: 'model',
                status: 'success',
                content: describeContextPreparedEvent(data)
            };
        case 'turn_diagnostics':
            return {
                eventType: 'turn_diagnostics',
                label: 'state',
                status: 'success',
                content: describeTurnDiagnosticsEvent(data)
            };
        default:
            return null;
    }
}

function describeContextPreparedEvent(data: any): string {
    const report = data?.report || {};
    const strategy = String(report.strategy || 'unchanged');
    const before = Number(report.beforeTokens ?? 0);
    const after = Number(report.afterTokens ?? 0);
    const savings = Number(report.compressionRatio ?? 0);
    if (strategy === 'unchanged' && !before && !after) {
        return 'Context unchanged';
    }
    if (strategy === 'unchanged') {
        return `Context unchanged (${before} tokens)`;
    }
    return `Context ${strategy}: ${before}→${after} tokens (${savings}% saved)`;
}

function describeTurnDiagnosticsEvent(data: any): string {
    const diagnostics = data?.diagnostics || {};
    const compactionCount = Number(diagnostics.compactionCount ?? 0);
    const totalSavings = Number(diagnostics.totalTokenSavings ?? 0);
    const parts: string[] = [];
    if (compactionCount || totalSavings) {
        parts.push(`${compactionCount} compaction${compactionCount === 1 ? '' : 's'}, ${totalSavings} tokens saved`);
    }
    const promptCache = diagnostics.promptCache;
    if (promptCache) {
        const support = String(promptCache.supported || 'none');
        const applied = promptCache.applied ? 'applied' : 'not applied';
        const cachedTokens = promptCache.observedCachedPromptTokens ?? 0;
        parts.push(`prompt cache ${support} (${applied}${cachedTokens ? `, ${cachedTokens} cached tokens` : ''})`);
    }
    if (!parts.length) {
        return 'Turn diagnostics: no compaction or prompt cache activity';
    }
    return `Turn diagnostics: ${parts.join('; ')}`;
}
