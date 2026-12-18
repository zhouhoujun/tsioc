/**
 * Context-usage projection for the browser Context workbench view.
 *
 * The gateway does not expose a provider prompt-section breakdown, so the
 * view estimates what can be observed locally (transcript parts, tool calls,
 * tool schema budget and the project AGENTS.md) and scales it to the live
 * prompt-token count when the model reports one. The raw report keeps the
 * estimate flag visible instead of pretending to be provider telemetry.
 */
export interface AgentWebContextSourceState {
    messages?: any[];
    tools?: any[];
    tokenUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
    turnTokenUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
    modelContextWindow?: number;
    toolSchemaReport?: { estimatedTokens?: number; count?: number; chars?: number; compacted?: number; total?: number };
}

export interface AgentWebContextCategory {
    id: string;
    label: string;
    tokens: number;
    percent: number;
    color: string;
}

export interface AgentWebContextSetupRow {
    id: string;
    label: string;
    tokens: number;
    percent: number;
}

export interface AgentWebContextHistoryPoint {
    index: number;
    label: string;
    added: number;
    total: number;
    cached: number;
}

export interface AgentWebContextView {
    usedTokens: number;
    windowTokens: number;
    usedPercent: number;
    cacheHitPercent: number | null;
    cacheTokens: number;
    estimated: boolean;
    hasData: boolean;
    categories: AgentWebContextCategory[];
    setupRows: AgentWebContextSetupRow[];
    history: AgentWebContextHistoryPoint[];
    peakAdded: number;
    raw: Record<string, any>;
    rawText: string;
}

export type AgentWebContextAddedMode = 'added' | 'total' | 'cache';

export type AgentWebContextLabel = (key: string, fallback: string) => string;

interface MessageTokens {
    text: number;
    thinking: number;
    images: number;
    shell: number;
    files: number;
    tools: number;
    system: number;
}

const CATEGORY_DEFS: Array<{ id: string; field: keyof Pick<MessageTokens, 'shell' | 'thinking' | 'files' | 'images' | 'text' | 'tools'>; key: string; fallback: string; color: string }> = [
    { id: 'shell', field: 'shell', key: 'contextShell', fallback: 'Shell', color: '#7fb89a' },
    { id: 'thinking', field: 'thinking', key: 'contextThinking', fallback: 'Thinking', color: '#c49a5a' },
    { id: 'files', field: 'files', key: 'contextFiles', fallback: 'Files', color: '#7f9fc9' },
    { id: 'images', field: 'images', key: 'contextImages', fallback: 'Images', color: '#b184c9' },
    { id: 'messages', field: 'text', key: 'contextMessages', fallback: 'Messages', color: '#8bb8c9' },
    { id: 'tools', field: 'tools', key: 'contextTools', fallback: 'Tools', color: '#9aa4b2' }
];

const SHELL_TOOL = /^(terminal|shell|bash|exec|command|run_?command|sh)$/i;
const FILE_TOOL = /(?:^|_)(?:read|write|edit|apply|delete|remove|move|rename|list|grep|glob|search|file|patch)(?:_|$)|^(?:read_file|write_file|edit_file|apply_patch)$/i;

export function estimateContextTokens(value: unknown): number {
    const text = typeof value === 'string' ? value : JSON.stringify(value ?? '');
    return text ? Math.ceil(text.length / 4) : 0;
}

export function formatContextTokens(value: number): string {
    const tokens = Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
    if (tokens >= 1_000_000) {
        return `${(tokens / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
    }
    if (tokens >= 1_000) {
        return `${(tokens / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
    }
    return String(tokens);
}

export function formatContextPercent(value: number): string {
    if (!Number.isFinite(value) || value <= 0) {
        return '0%';
    }
    if (value > 0 && value < 0.1) {
        return '<0.1%';
    }
    return `${value.toFixed(1).replace(/\.0$/, '')}%`;
}

function numberValue(usage: any, keys: string[]): number | undefined {
    if (!usage || typeof usage !== 'object') {
        return undefined;
    }
    for (const key of keys) {
        const value = Number(usage[key]);
        if (Number.isFinite(value)) {
            return value;
        }
    }
    return undefined;
}

function messageText(message: any): string {
    const content = String(message?.content || '');
    if (content) {
        return content;
    }
    const parts = Array.isArray(message?.parts) ? message.parts : [];
    return parts
        .filter((part: any) => part?.type === 'text')
        .map((part: any) => String(part.text || ''))
        .join('\n');
}

function toolKind(name: string): 'shell' | 'files' | 'tools' {
    const value = String(name || '');
    if (SHELL_TOOL.test(value)) {
        return 'shell';
    }
    if (FILE_TOOL.test(value)) {
        return 'files';
    }
    return 'tools';
}

function summarizeMessage(message: any): MessageTokens {
    const totals: MessageTokens = { text: 0, thinking: 0, images: 0, shell: 0, files: 0, tools: 0, system: 0 };
    if (!message || typeof message !== 'object') {
        return totals;
    }
    const role = String(message.role || '');
    const text = messageText(message);
    const thinking = String(message.metadata?.reasoningContent || '');
    const parts = Array.isArray(message.parts) ? message.parts : [];
    const images = parts.filter((part: any) => part?.type === 'image').length;
    if (role === 'system') {
        totals.system += estimateContextTokens(text);
    } else if (role === 'tool') {
        const kind = toolKind(message.name);
        totals[kind] += estimateContextTokens(text);
    } else {
        totals.text += estimateContextTokens(text);
        totals.thinking += estimateContextTokens(thinking);
    }
    totals.images += images * 1200;
    const toolCalls = Array.isArray(message.metadata?.toolCalls) ? message.metadata.toolCalls : [];
    for (const call of toolCalls) {
        const kind = toolKind(call?.name);
        const input = call?.input === undefined ? '' : call.input;
        totals[kind] += estimateContextTokens({ name: call?.name || '', input });
    }
    return totals;
}

function sumMessageTokens(tokens: MessageTokens): number {
    return tokens.text + tokens.thinking + tokens.images + tokens.shell + tokens.files + tokens.tools + tokens.system;
}

function withPercent<T extends { tokens: number }>(rows: T[], usedTokens: number): Array<T & { percent: number }> {
    return rows.map(row => ({
        ...row,
        percent: usedTokens > 0 ? Math.round(row.tokens / usedTokens * 10000) / 100 : 0
    }));
}

export function buildAgentWebContextView(
    state: AgentWebContextSourceState | null | undefined,
    label: AgentWebContextLabel,
    agentsDocText = ''
): AgentWebContextView {
    const messages = Array.isArray(state?.messages) ? state.messages : [];
    const totals: MessageTokens = { text: 0, thinking: 0, images: 0, shell: 0, files: 0, tools: 0, system: 0 };
    const history: AgentWebContextHistoryPoint[] = [];
    let previousTotal = 0;
    let turnEstimate = 0;
    let turnUsage: any = null;
    let lastPrompt = 0;
    let lastCached: number | undefined;

    const flushTurn = () => {
        if (turnEstimate <= 0 && !turnUsage) {
            return;
        }
        const prompt = numberValue(turnUsage, ['promptTokens', 'prompt_tokens', 'input_tokens']);
        const cached = numberValue(turnUsage, ['cachedPromptTokens', 'cached_prompt_tokens']);
        let total = previousTotal + turnEstimate;
        let added = turnEstimate;
        if (prompt != null && prompt > 0) {
            total = prompt;
            added = Math.max(0, prompt - previousTotal);
        }
        const cachedValue = cached != null ? cached : 0;
        if (total > 0 || added > 0) {
            history.push({
                index: history.length + 1,
                label: `#${history.length + 1} · ${formatContextTokens(added)}`,
                added,
                total,
                cached: cachedValue
            });
            previousTotal = total;
        }
        turnEstimate = 0;
        turnUsage = null;
    };

    for (const message of messages) {
        const role = String(message?.role || '');
        if (role === 'user') {
            flushTurn();
        }
        const tokens = summarizeMessage(message);
        totals.text += tokens.text;
        totals.thinking += tokens.thinking;
        totals.images += tokens.images;
        totals.shell += tokens.shell;
        totals.files += tokens.files;
        totals.tools += tokens.tools;
        totals.system += tokens.system;
        turnEstimate += sumMessageTokens(tokens);
        const usage = message?.metadata?.usage;
        const prompt = numberValue(usage, ['promptTokens', 'prompt_tokens', 'input_tokens']);
        if (prompt != null && prompt > 0) {
            turnUsage = usage;
            lastPrompt = prompt;
            lastCached = numberValue(usage, ['cachedPromptTokens', 'cached_prompt_tokens']);
        }
    }
    flushTurn();

    const toolSchemaTokens = Math.max(0, Number(state?.toolSchemaReport?.estimatedTokens || 0));
    const agentsDocTokens = estimateContextTokens(agentsDocText);
    const setupRaw: Array<{ id: string; label: string; tokens: number }> = [];
    if (toolSchemaTokens > 0) {
        setupRaw.push({ id: 'toolCatalog', label: label('contextToolCatalog', 'Tool catalog'), tokens: toolSchemaTokens });
    }
    if (agentsDocTokens > 0) {
        setupRaw.push({ id: 'agentsDoc', label: label('contextAgentsDoc', 'AGENTS.md (project)'), tokens: agentsDocTokens });
    }
    if (totals.system > 0) {
        setupRaw.push({ id: 'system', label: label('contextSystem', 'System'), tokens: totals.system });
    }

    const rawCategories = CATEGORY_DEFS.map(def => ({
        id: def.id,
        label: label(def.key, def.fallback),
        color: def.color,
        tokens: totals[def.field]
    })).filter(item => item.tokens > 0);
    const estimatedTotal = rawCategories.reduce((sum, item) => sum + item.tokens, 0)
        + setupRaw.reduce((sum, item) => sum + item.tokens, 0);
    const turnPrompt = Math.max(0, Number(state?.turnTokenUsage?.promptTokens || 0));
    const cumulativePrompt = Math.max(0, Number(state?.tokenUsage?.promptTokens || 0));
    const reportedPrompt = turnPrompt > 0 ? turnPrompt : cumulativePrompt > 0 ? cumulativePrompt : lastPrompt;
    const usedTokens = reportedPrompt > 0
        ? reportedPrompt
        : estimatedTotal;
    const scale = reportedPrompt > 0 && estimatedTotal > 0 ? reportedPrompt / estimatedTotal : 1;
    const scaleRows = <T extends { tokens: number }>(rows: T[]): T[] => rows.map(row => ({
        ...row,
        tokens: Math.max(0, Math.round(row.tokens * scale))
    }));
    const categories = withPercent(scaleRows(rawCategories), usedTokens)
        .sort((a, b) => b.tokens - a.tokens) as AgentWebContextCategory[];
    const setupRows = withPercent(scaleRows(setupRaw), usedTokens) as AgentWebContextSetupRow[];
    const windowTokens = Math.max(0, Number(state?.modelContextWindow || 0));
    const usedPercent = windowTokens > 0
        ? Math.min(100, Math.round(usedTokens / windowTokens * 1000) / 10)
        : 0;
    const cachedTokens = lastCached != null ? lastCached : 0;
    const cacheHitPercent = lastCached != null && lastPrompt > 0
        ? Math.round(lastCached / lastPrompt * 10000) / 100
        : null;
    const peakAdded = history.reduce((max, point) => Math.max(max, point.added), 0);
    const raw = {
        estimated: true,
        usedTokens,
        windowTokens,
        usedPercent,
        reportedPromptTokens: reportedPrompt,
        cacheHitPercent,
        cachedTokens,
        categories: categories.map(item => ({ id: item.id, tokens: item.tokens, percent: item.percent })),
        setup: setupRows.map(item => ({ id: item.id, tokens: item.tokens, percent: item.percent })),
        history: history.map(point => ({ index: point.index, added: point.added, total: point.total, cached: point.cached }))
    };
    return {
        usedTokens,
        windowTokens,
        usedPercent,
        cacheHitPercent,
        cacheTokens: cachedTokens,
        estimated: true,
        hasData: usedTokens > 0 || categories.length > 0 || setupRows.length > 0 || history.length > 0,
        categories,
        setupRows,
        history,
        peakAdded,
        raw,
        rawText: JSON.stringify(raw, null, 2)
    };
}
