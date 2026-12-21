import type { AgentWebContextView } from './context-panel-model';
import { estimateContextTokens } from './context-panel-model';

/**
 * Opencode-style Context statistics and role breakdown.
 *
 * The stats grid mirrors the opencode Context tab (Session, Messages,
 * Provider, Model, limit, token totals, usage, cache, cost, timestamps).
 * Fields the runtime does not record stay null so the UI can render "—"
 * instead of inventing values.
 */
export interface AgentWebContextStatsSource {
    sessionId?: string;
    provider?: string;
    model?: string;
    messages?: any[];
    sessions?: Array<{
        id?: string;
        current?: boolean;
        title?: string;
        createdAt?: number;
        updatedAt?: number;
    }>;
    tokenUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
    turnTokenUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
}

export interface AgentWebContextStats {
    session: string;
    messageCount: number;
    provider: string;
    model: string;
    limit: number | null;
    totalTokens: number | null;
    usage: number | null;
    inputTokens: number | null;
    outputTokens: number | null;
    reasoningTokens: number | null;
    cacheReadTokens: number | null;
    cacheWriteTokens: number | null;
    userMessages: number;
    assistantMessages: number;
    totalCost: number | null;
    sessionCreated: number | null;
    lastActivity: number | null;
}

export type AgentWebContextBreakdownKey = 'system' | 'user' | 'assistant' | 'tool' | 'other';

export interface AgentWebContextBreakdownSegment {
    id: AgentWebContextBreakdownKey;
    label: string;
    tokens: number;
    percent: number;
    color: string;
}

const PROMPT_KEYS = ['promptTokens', 'prompt_tokens', 'input_tokens'];
const COMPLETION_KEYS = ['completionTokens', 'completion_tokens', 'output_tokens'];
const TOTAL_KEYS = ['totalTokens', 'total_tokens'];
const REASONING_KEYS = ['reasoningTokens', 'reasoning_tokens'];
const CACHE_READ_KEYS = ['cachedPromptTokens', 'cached_prompt_tokens', 'cacheReadTokens', 'cache_read_input_tokens'];
const CACHE_WRITE_KEYS = ['cacheWriteTokens', 'cacheCreationPromptTokens', 'cache_creation_input_tokens'];

const BREAKDOWN_COLORS: Record<AgentWebContextBreakdownKey, string> = {
    system: '#8f9fc9',
    user: '#7fb89a',
    assistant: '#c49a5a',
    tool: '#a58ac9',
    other: '#6c727a'
};

function numberValue(source: any, keys: string[]): number | undefined {
    if (!source || typeof source !== 'object') {
        return undefined;
    }
    for (const key of keys) {
        const value = source[key];
        if (typeof value === 'number' && Number.isFinite(value)) {
            return value;
        }
    }
    return undefined;
}

function hasUsageNumbers(usage: any): boolean {
    return !!usage && typeof usage === 'object' && (
        numberValue(usage, PROMPT_KEYS) != null
        || numberValue(usage, COMPLETION_KEYS) != null
        || numberValue(usage, TOTAL_KEYS) != null
        || numberValue(usage, REASONING_KEYS) != null
        || numberValue(usage, CACHE_READ_KEYS) != null
        || numberValue(usage, CACHE_WRITE_KEYS) != null
    );
}

function messageText(message: any): string {
    const content = String(message?.content || '');
    if (content) {
        return content;
    }
    const parts = Array.isArray(message?.parts) ? message.parts : [];
    return parts
        .filter((part: any) => part?.type === 'text')
        .map((part: any) => String(part?.text || ''))
        .join('\n');
}

interface UsageTotals {
    seen: boolean;
    prompt: number;
    completion: number;
    total: number;
    reasoning: number;
    reasoningSeen: boolean;
    cacheRead: number;
    cacheReadSeen: boolean;
    cacheWrite: number;
    cacheWriteSeen: boolean;
    cost: number;
    costSeen: boolean;
    latestAssistantAt: number | null;
    latestProvider: string;
    latestModel: string;
}

function collectUsage(messages: any[]): UsageTotals {
    const totals: UsageTotals = {
        seen: false,
        prompt: 0,
        completion: 0,
        total: 0,
        reasoning: 0,
        reasoningSeen: false,
        cacheRead: 0,
        cacheReadSeen: false,
        cacheWrite: 0,
        cacheWriteSeen: false,
        cost: 0,
        costSeen: false,
        latestAssistantAt: null,
        latestProvider: '',
        latestModel: ''
    };
    for (const message of messages) {
        const metadata = message?.metadata;
        const usage = metadata?.usage;
        const providerUsage = metadata?.providerUsage;
        if (!hasUsageNumbers(usage) && !hasUsageNumbers(providerUsage)) {
            continue;
        }
        totals.seen = true;
        const prompt = numberValue(usage, PROMPT_KEYS) ?? numberValue(providerUsage, PROMPT_KEYS) ?? 0;
        const completion = numberValue(usage, COMPLETION_KEYS) ?? numberValue(providerUsage, COMPLETION_KEYS) ?? 0;
        const explicitTotal = numberValue(usage, TOTAL_KEYS) ?? numberValue(providerUsage, TOTAL_KEYS);
        totals.prompt += prompt;
        totals.completion += completion;
        totals.total += explicitTotal ?? prompt + completion;

        const reasoning = numberValue(usage, REASONING_KEYS)
            ?? numberValue(providerUsage, REASONING_KEYS)
            ?? numberValue(providerUsage?.completion_tokens_details, ['reasoning_tokens'])
            ?? numberValue(providerUsage?.output_tokens_details, ['reasoning_tokens']);
        if (reasoning != null) {
            totals.reasoningSeen = true;
            totals.reasoning += reasoning;
        }
        const cacheRead = numberValue(usage, CACHE_READ_KEYS)
            ?? numberValue(providerUsage, CACHE_READ_KEYS)
            ?? numberValue(providerUsage?.prompt_tokens_details, ['cached_tokens']);
        if (cacheRead != null) {
            totals.cacheReadSeen = true;
            totals.cacheRead += cacheRead;
        }
        const cacheWrite = numberValue(usage, CACHE_WRITE_KEYS)
            ?? numberValue(providerUsage, CACHE_WRITE_KEYS);
        if (cacheWrite != null) {
            totals.cacheWriteSeen = true;
            totals.cacheWrite += cacheWrite;
        }
        const cost = numberValue(usage, ['cost']) ?? numberValue(metadata, ['cost']);
        if (cost != null) {
            totals.costSeen = true;
            totals.cost += cost;
        }
        if (String(message?.role || '') === 'assistant') {
            const createdAt = Number(message?.createdAt || 0);
            if (createdAt > 0) {
                totals.latestAssistantAt = Math.max(totals.latestAssistantAt || 0, createdAt);
            }
            if (typeof metadata?.provider === 'string' && metadata.provider.trim()) {
                totals.latestProvider = metadata.provider.trim();
            }
            if (typeof metadata?.model === 'string' && metadata.model.trim()) {
                totals.latestModel = metadata.model.trim();
            }
        }
    }
    return totals;
}

export function buildAgentWebContextStats(
    state: AgentWebContextStatsSource | null | undefined,
    view: AgentWebContextView
): AgentWebContextStats {
    const messages = Array.isArray(state?.messages) ? state.messages : [];
    const sessions = Array.isArray(state?.sessions) ? state.sessions : [];
    const sessionId = String(state?.sessionId || '').trim();
    const current = sessions.find(item => String(item?.id || '') === sessionId)
        || sessions.find(item => item?.current === true);
    const usage = collectUsage(messages);
    const stateUsage = state?.tokenUsage || {};
    const statePrompt = Math.max(0, Number(stateUsage.promptTokens || 0));
    const stateCompletion = Math.max(0, Number(stateUsage.completionTokens || 0));
    const stateTotal = Math.max(0, Number(stateUsage.totalTokens || 0));
    const hasTokenData = usage.seen || statePrompt > 0 || stateCompletion > 0 || stateTotal > 0;
    const messageTotal = messages.length;
    const userMessages = messages.reduce((count, message) => count + (String(message?.role || '') === 'user' ? 1 : 0), 0);
    const assistantMessages = messages.reduce((count, message) => count + (String(message?.role || '') === 'assistant' ? 1 : 0), 0);
    const firstMessageAt = messages.reduce((first, message) => {
        const createdAt = Number(message?.createdAt || 0);
        if (createdAt <= 0) {
            return first;
        }
        return !first || createdAt < first ? createdAt : first;
    }, 0);
    const lastMessageAt = messages.reduce((last, message) => {
        const createdAt = Number(message?.createdAt || 0);
        return createdAt > last ? createdAt : last;
    }, 0);
    const sessionCreated = Number(current?.createdAt || 0) || firstMessageAt || null;
    const session = String(current?.title || '').trim() || sessionId || '—';
    const provider = usage.latestProvider || String(state?.provider || '').trim();
    const model = usage.latestModel || String(state?.model || '').trim();
    return {
        session,
        messageCount: messageTotal,
        provider,
        model,
        limit: view.windowTokens > 0 ? view.windowTokens : null,
        totalTokens: hasTokenData ? Math.max(usage.total, stateTotal) : null,
        usage: view.windowTokens > 0 ? view.usedPercent : null,
        inputTokens: hasTokenData ? Math.max(usage.prompt, statePrompt) : null,
        outputTokens: hasTokenData ? Math.max(usage.completion, stateCompletion) : null,
        reasoningTokens: usage.reasoningSeen ? usage.reasoning : null,
        cacheReadTokens: usage.cacheReadSeen ? usage.cacheRead : null,
        cacheWriteTokens: usage.cacheWriteSeen ? usage.cacheWrite : null,
        userMessages,
        assistantMessages,
        totalCost: usage.costSeen ? usage.cost : null,
        sessionCreated,
        lastActivity: usage.latestAssistantAt || lastMessageAt || null
    };
}

function breakdownLabel(key: AgentWebContextBreakdownKey, label: (key: string, fallback: string) => string): string {
    if (key === 'system') return label('contextBreakdownSystem', 'System');
    if (key === 'user') return label('contextBreakdownUser', 'User');
    if (key === 'assistant') return label('contextBreakdownAssistant', 'Assistant');
    if (key === 'tool') return label('contextBreakdownTool', 'Tool Calls');
    return label('contextBreakdownOther', 'Other');
}

export function buildAgentWebContextBreakdown(
    state: AgentWebContextStatsSource | null | undefined,
    view: AgentWebContextView,
    label: (key: string, fallback: string) => string,
    palette?: { breakdownColors?: Record<string, string> }
): AgentWebContextBreakdownSegment[] {
    const target = Math.max(0, Math.round(Number(view.usedTokens || 0)));
    if (!target) {
        return [];
    }
    const messages = Array.isArray(state?.messages) ? state.messages : [];
    let user = 0;
    let assistant = 0;
    let tool = 0;
    for (const message of messages) {
        const role = String(message?.role || '');
        if (role === 'user') {
            user += estimateContextTokens(messageText(message));
        } else if (role === 'assistant') {
            assistant += estimateContextTokens(messageText(message));
            const thinking = String(message?.metadata?.reasoningContent || '');
            assistant += estimateContextTokens(thinking);
            const toolCalls = Array.isArray(message?.metadata?.toolCalls) ? message.metadata.toolCalls : [];
            for (const call of toolCalls) {
                tool += estimateContextTokens({ name: call?.name || '', input: call?.input });
            }
        } else if (role === 'tool') {
            tool += estimateContextTokens(messageText(message));
        }
    }
    // Setup & rules rows already express the provider-reported system overhead;
    // the unattributed residual belongs to "other", not the system prompt.
    let system = view.setupRows
        .filter(row => row.id !== 'unattributed')
        .reduce((sum, row) => sum + row.tokens, 0);
    const visibleTotal = system + user + assistant + tool;
    let scaledSystem = system;
    let scaledUser = user;
    let scaledAssistant = assistant;
    let scaledTool = tool;
    let other = 0;
    if (visibleTotal > target) {
        const scale = target / visibleTotal;
        scaledSystem = Math.floor(system * scale);
        scaledUser = Math.floor(user * scale);
        scaledAssistant = Math.floor(assistant * scale);
        scaledTool = Math.floor(tool * scale);
        const allocated = scaledSystem + scaledUser + scaledAssistant + scaledTool;
        other = Math.max(0, target - allocated);
    } else {
        other = Math.max(0, target - visibleTotal);
    }
    const rows: Array<{ id: AgentWebContextBreakdownKey; tokens: number }> = [
        { id: 'system', tokens: scaledSystem },
        { id: 'user', tokens: scaledUser },
        { id: 'assistant', tokens: scaledAssistant },
        { id: 'tool', tokens: scaledTool },
        { id: 'other', tokens: other }
    ];
    return rows
        .filter(row => row.tokens > 0)
        .map(row => ({
            id: row.id,
            label: breakdownLabel(row.id, label),
            tokens: row.tokens,
            percent: Math.round(row.tokens / target * 1000) / 10,
            color: palette?.breakdownColors?.[row.id] || BREAKDOWN_COLORS[row.id]
        }));
}
