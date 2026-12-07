import type { AgentTurnAgentConfig } from '@tsdi/agent';
import { AppRpcError } from '../contracts/AppRpc';
import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { parseTurnMessage, requireSessionId, requireTurnInput } from './request-helpers';

interface TurnRpcHost {
    uuid: { generate(): string };
    runtime: any;
    sessions: { has(sessionId: string): Promise<boolean> };
    sessionHandler: { track(sessionId: string): void };
    questionStore?: any;
    events?: { questionAnswered?(sessionId: string, hasPending?: boolean): void };
    questionResponses: Map<string, { questionId: string; sessionId: string; status: 'answered' | 'dismissed'; answer?: string; updatedAt: number }>;
    onQuestionAnswered?: ((questionId: string, sessionId: string, answer?: string, dismissed?: boolean) => void | Promise<void>) | null;
    ensureSessionAccess(sessionId: string, context: any, options?: { createIfMissing?: boolean }): Promise<void>;
    setSessionWorkspace(sessionId: string): Promise<void>;
}

export function optionalProfile(value: any): string | undefined {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function optionalAgent(value: any): AgentTurnAgentConfig | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return undefined;
    }
    const agent: AgentTurnAgentConfig = {};
    const permissions = (value as any).permissions;
    if (permissions && typeof permissions === 'object' && !Array.isArray(permissions)) {
        const clean: Record<string, 'allow' | 'ask' | 'deny'> = {};
        for (const [toolName, level] of Object.entries(permissions as Record<string, unknown>)) {
            if (level === 'allow' || level === 'ask' || level === 'deny') {
                clean[toolName] = level;
            }
        }
        if (Object.keys(clean).length > 0) {
            agent.permissions = clean;
        }
    }
    const maxSteps = (value as any).maxSteps;
    if (typeof maxSteps === 'number' && Number.isInteger(maxSteps) && maxSteps > 0) {
        agent.maxSteps = maxSteps;
    }
    const reasoning = (value as any).reasoning;
    if (typeof reasoning === 'boolean') {
        agent.reasoning = reasoning;
    }
    return Object.keys(agent).length > 0 ? agent : undefined;
}

export async function runTurn(host: TurnRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const message = parseTurnMessage(params?.message);
    const input = requireTurnInput(params?.input, message, 'run.turn input');
    const profile = optionalProfile(params?.profile);
    const agent = optionalAgent(params?.agent);
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim()
        ? params.sessionId.trim()
        : `rpc-${host.uuid.generate()}`;
    await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
    host.sessionHandler.track(sessionId);
    await host.setSessionWorkspace(sessionId);
    const turn = await host.runtime.runTurn(sessionId, input, context.principalId, message, profile, agent, typeof params?.workspace === 'string' && params.workspace.trim() ? params.workspace.trim() : undefined);
    const messages = await host.runtime.getMessages(sessionId);
    return {
        sessionId,
        turn,
        message: messages[messages.length - 1] ?? null
    };
}

export async function answerQuestion(host: TurnRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const questionId = String(params?.questionId || '').trim();
    if (!questionId) throw new AppRpcError(-32602, 'questionId is required');
    const action = params?.action === 'dismiss' ? 'dismiss' : 'answer';
    const answer = typeof params?.answer === 'string' ? params.answer.trim() : '';
    if (action === 'answer' && !answer) throw new AppRpcError(-32602, 'answer is required');
    if (host.questionStore) {
        const outcome = action === 'dismiss'
            ? host.questionStore.dismiss(questionId, sessionId)
            : host.questionStore.answer(questionId, sessionId, answer);
        if (outcome.expired) {
            throw new AppRpcError(-32603, 'Question expired');
        }
        const result = toQuestionView(outcome.result);
        if (!outcome.expired && host.onQuestionAnswered) {
            await host.onQuestionAnswered(questionId, sessionId, action === 'answer' ? answer : undefined, action === 'dismiss');
        }
        if (!outcome.duplicate) host.events?.questionAnswered?.(sessionId, !!host.questionStore.listPending?.(sessionId)?.length);
        return { ...result, duplicate: outcome.duplicate };
    }
    const key = `${sessionId}:${questionId}`;
    const existing = host.questionResponses.get(key);
    if (existing) return { ...existing, duplicate: true };
    const result = { questionId, sessionId, status: action === 'answer' ? 'answered' as const : 'dismissed' as const, ...(answer ? { answer } : {}), updatedAt: Date.now() };
    host.questionResponses.set(key, result);
    host.events?.questionAnswered?.(sessionId);
    if (host.onQuestionAnswered) {
        await host.onQuestionAnswered(questionId, sessionId, action === 'answer' ? answer : undefined, action === 'dismiss');
    }
    return { ...result, duplicate: false };
}

export async function listQuestionResponses(host: TurnRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    if (host.questionStore) {
        return host.questionStore.list(sessionId).map((item: any) => toQuestionView(item));
    }
    return Array.from(host.questionResponses.values()).filter(item => item.sessionId === sessionId);
}

export function toQuestionView(item: any): any {
    return {
        questionId: item.questionId,
        sessionId: item.sessionId,
        status: item.status,
        question: item.question,
        options: item.options,
        context: item.context,
        severity: item.severity,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        expiresAt: item.expiresAt,
        ...(item.answer ? { answer: item.answer } : {})
    };
}

export async function compactSession(host: TurnRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const reason = typeof params?.reason === 'string' && params.reason.trim()
        ? params.reason.trim()
        : undefined;
    return host.runtime.compactNow(sessionId, reason);
}

export async function cancelTurn(host: TurnRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    if (!await host.sessions.has(sessionId)) {
        // Idempotent cancel: there is nothing to cancel for an unknown session.
        return { sessionId, cancelled: false, compensated: 0, toolCallIds: [] };
    }
    await host.ensureSessionAccess(sessionId, context);
    const result = await host.runtime.cancelTurn(sessionId);
    return {
        sessionId,
        cancelled: result.cancelled,
        compensated: result.compensated,
        toolCallIds: result.toolCallIds
    };
}
