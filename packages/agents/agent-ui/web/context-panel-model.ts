/**
 * Context-usage projection for the browser Context workbench view.
 *
 * The gateway does not expose a provider prompt-section breakdown, so the
 * view estimates what can be observed locally (transcript parts, tool calls,
 * tool schema budget, skills/AGENTS.md) and follows opencode's latest Context
 * content scope: Session buckets (Checkpoint, Shell, Subagents, Code Mode,
 * Files, Images, Messages, Thinking, Notices) plus Setup & rules (Skills,
 * Tool catalog, MCP instructions, AGENTS.md project/global, System) and an
 * Unattributed residual when the provider prompt is larger than the estimate.
 */
export interface AgentWebContextSourceState {
    messages?: any[];
    tools?: any[];
    mentionCatalog?: any[];
    settingsSkills?: Array<{ id?: string; summary?: string }>;
    settingsMcpServers?: Array<{ id?: string; title?: string; target?: string; allowedTools?: string[] }>;
    mcpInstructions?: string;
    tokenUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
    turnTokenUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
    modelContextWindow?: number;
    toolSchemaReport?: { estimatedTokens?: number; count?: number; chars?: number; compacted?: number; total?: number };
    contextPreparation?: any;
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
    color: string;
}

export interface AgentWebContextHistoryPoint {
    index: number;
    added: number;
    total: number;
    cached: number;
    cachePct: number | null;
    primaryCategory?: string;
}

export interface AgentWebContextView {
    usedTokens: number;
    windowTokens: number;
    usedPercent: number;
    cacheHitPercent: number | null;
    cacheTokens: number;
    cacheMissCount: number;
    estimated: boolean;
    hasData: boolean;
    categories: AgentWebContextCategory[];
    setupRows: AgentWebContextSetupRow[];
    unattributedTokens: number;
    history: AgentWebContextHistoryPoint[];
    peakAdded: number;
    lastCachePct: number | null;
    raw: Record<string, any>;
    rawText: string;
}

export type AgentWebContextAddedMode = 'added' | 'total' | 'cache';

export type AgentWebContextLabel = (key: string, fallback: string) => string;

export interface AgentWebContextPalette {
    categoryColors?: Record<string, string>;
}

interface MessageTokens {
    compaction: number;
    shell: number;
    agents: number;
    codemode: number;
    files: number;
    media: number;
    chat: number;
    reasoning: number;
    notices: number;
    baseline: number;
}

type BucketId = keyof MessageTokens | 'skills' | 'cm_catalog' | 'mcp' | 'agents_local' | 'agents_global' | 'unattributed';

interface BucketDef {
    id: BucketId;
    key: string;
    fallback: string;
    color: string;
}

const SESSION_BUCKETS: Array<BucketDef & { id: keyof MessageTokens }> = [
    { id: 'compaction', key: 'contextCompaction', fallback: 'Checkpoint', color: '#6f8f9f' },
    { id: 'shell', key: 'contextShell', fallback: 'Shell', color: '#7fb89a' },
    { id: 'agents', key: 'contextSubagents', fallback: 'Subagents', color: '#a58ac9' },
    { id: 'codemode', key: 'contextCodeMode', fallback: 'Code Mode', color: '#8fa4b8' },
    { id: 'files', key: 'contextFiles', fallback: 'Files', color: '#7f9fc9' },
    { id: 'media', key: 'contextImages', fallback: 'Images', color: '#b184c9' },
    { id: 'chat', key: 'contextMessages', fallback: 'Messages', color: '#8bb8c9' },
    { id: 'reasoning', key: 'contextThinking', fallback: 'Thinking', color: '#c49a5a' },
    { id: 'notices', key: 'contextNotices', fallback: 'Notices', color: '#9aa4b2' }
];

const SETUP_BUCKETS: BucketDef[] = [
    { id: 'skills', key: 'contextSkills', fallback: 'Skills', color: '#c98ab0' },
    { id: 'cm_catalog', key: 'contextToolCatalog', fallback: 'Tool catalog', color: '#8f9fc9' },
    { id: 'mcp', key: 'contextMcp', fallback: 'MCP instructions', color: '#7fb9b0' },
    { id: 'agents_local', key: 'contextAgentsDoc', fallback: 'AGENTS.md (project)', color: '#c9a56a' },
    { id: 'agents_global', key: 'contextAgentsGlobal', fallback: 'AGENTS.md (global)', color: '#c9a56a' },
    { id: 'baseline', key: 'contextSystem', fallback: 'System', color: '#8f8f8f' }
];

const UNATTRIBUTED_BUCKET: BucketDef = {
    id: 'unattributed', key: 'contextUnattributed', fallback: 'Unattributed', color: '#6c727a'
};

const SHELL_TOOL = /^(terminal|shell|bash|exec|command|run_?command|sh)$/i;
const AGENT_TOOL = /^(?:spawn_agent|delegate|subagent|agent_?task|sub_?agent|task)$/i;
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

function toolKind(name: string): 'shell' | 'files' | 'agents' | 'codemode' {
    const value = String(name || '');
    if (SHELL_TOOL.test(value)) {
        return 'shell';
    }
    if (AGENT_TOOL.test(value)) {
        return 'agents';
    }
    if (FILE_TOOL.test(value)) {
        return 'files';
    }
    return 'codemode';
}

function summarizeMessage(message: any): MessageTokens {
    const totals: MessageTokens = { compaction: 0, shell: 0, agents: 0, codemode: 0, files: 0, media: 0, chat: 0, reasoning: 0, notices: 0, baseline: 0 };
    if (!message || typeof message !== 'object') {
        return totals;
    }
    const role = String(message.role || '');
    const text = messageText(message);
    const thinking = String(message.metadata?.reasoningContent || '');
    const parts = Array.isArray(message.parts) ? message.parts : [];
    const images = parts.filter((part: any) => part?.type === 'image').length;
    if (role === 'system') {
        if (message.metadata?.compactionSummary) {
            totals.compaction += estimateContextTokens(text);
        } else if (message.metadata?.kind === 'notice' || message.name === 'notice') {
            totals.notices += estimateContextTokens(text);
        } else {
            totals.baseline += estimateContextTokens(text);
        }
    } else if (role === 'tool') {
        const kind = toolKind(message.name);
        totals[kind] += estimateContextTokens(text);
    } else {
        totals.chat += estimateContextTokens(text);
        totals.reasoning += estimateContextTokens(thinking);
    }
    totals.media += images * 1200;
    const toolCalls = Array.isArray(message.metadata?.toolCalls) ? message.metadata.toolCalls : [];
    for (const call of toolCalls) {
        const kind = toolKind(call?.name);
        const input = call?.input === undefined ? '' : call.input;
        totals[kind] += estimateContextTokens({ name: call?.name || '', input });
    }
    return totals;
}

function sumMessageTokens(tokens: MessageTokens): number {
    return tokens.compaction + tokens.shell + tokens.agents + tokens.codemode + tokens.files
        + tokens.media + tokens.chat + tokens.reasoning + tokens.notices + tokens.baseline;
}

function withPercent<T extends { tokens: number }>(rows: T[], denominator: number): Array<T & { percent: number }> {
    return rows.map(row => ({
        ...row,
        percent: denominator > 0 ? Math.round(row.tokens / denominator * 10000) / 100 : 0
    }));
}

function skillTokens(state: AgentWebContextSourceState): number {
    const catalog = Array.isArray(state.mentionCatalog) ? state.mentionCatalog.filter((item: any) => item?.kind === 'skill') : [];
    if (catalog.length) {
        return estimateContextTokens(catalog.map((item: any) => `${item?.id || ''} ${item?.title || ''} ${item?.description || ''}`));
    }
    const skills = Array.isArray(state.settingsSkills) ? state.settingsSkills : [];
    return skills.length ? estimateContextTokens(skills.map(item => `${item?.id || ''} ${item?.summary || ''}`)) : 0;
}

function mcpTokens(state: AgentWebContextSourceState): number {
    if (typeof state.mcpInstructions === 'string' && state.mcpInstructions.trim()) {
        return estimateContextTokens(state.mcpInstructions);
    }
    const servers = Array.isArray(state.settingsMcpServers) ? state.settingsMcpServers : [];
    if (servers.length) {
        return estimateContextTokens(servers.map(server => `${server?.id || ''} ${server?.title || ''} ${(server?.allowedTools || []).join(' ')}`));
    }
    const tools = Array.isArray(state.tools) ? state.tools : [];
    const mcpTools = tools.filter((tool: any) => /mcp/i.test(`${tool?.toolset || ''} ${tool?.name || ''}`));
    return mcpTools.length ? estimateContextTokens(mcpTools.map((tool: any) => String(tool?.name || ''))) : 0;
}

function toolCatalogTokens(state: AgentWebContextSourceState): number {
    const report = Math.max(0, Number(state.toolSchemaReport?.estimatedTokens || 0));
    if (report > 0) {
        return report;
    }
    const tools = Array.isArray(state.tools) ? state.tools : [];
    return tools.length ? estimateContextTokens(tools.map((tool: any) => `${tool?.name || ''} ${tool?.toolset || ''}`)) : 0;
}

export function buildAgentWebContextView(
    state: AgentWebContextSourceState | null | undefined,
    label: AgentWebContextLabel,
    agentsDocText = '',
    agentsGlobalText = '',
    palette?: AgentWebContextPalette
): AgentWebContextView {
    const messages = Array.isArray(state?.messages) ? state.messages : [];
    const totals: MessageTokens = { compaction: 0, shell: 0, agents: 0, codemode: 0, files: 0, media: 0, chat: 0, reasoning: 0, notices: 0, baseline: 0 };
    const turnBuckets: MessageTokens = { compaction: 0, shell: 0, agents: 0, codemode: 0, files: 0, media: 0, chat: 0, reasoning: 0, notices: 0, baseline: 0 };
    const colorFor = (id: string, fallback: string): string => palette?.categoryColors?.[id] || fallback;
    const history: AgentWebContextHistoryPoint[] = [];
    let previousTotal = 0;
    let turnEstimate = 0;
    let turnUsage: any = null;
    let lastPrompt = 0;
    let lastCached: number | undefined;
    let cacheSeen = false;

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
        const cachePct = cached != null && total > 0 ? Math.round(cachedValue / total * 10000) / 100 : null;
        if (total > 0 || added > 0) {
            const ids = Object.keys(turnBuckets).filter(id => id !== 'baseline' && turnBuckets[id as keyof MessageTokens] > 0);
            const candidates = ids.length ? ids : Object.keys(turnBuckets).filter(id => turnBuckets[id as keyof MessageTokens] > 0);
            candidates.sort((a, b) => turnBuckets[b as keyof MessageTokens] - turnBuckets[a as keyof MessageTokens]);
            history.push({
                index: history.length + 1,
                added,
                total,
                cached: cachedValue,
                cachePct,
                ...(candidates[0] ? { primaryCategory: candidates[0] } : {})
            });
            previousTotal = total;
        }
        turnEstimate = 0;
        turnUsage = null;
        for (const key of Object.keys(turnBuckets) as Array<keyof MessageTokens>) {
            turnBuckets[key] = 0;
        }
    };

    for (const message of messages) {
        const role = String(message?.role || '');
        if (role === 'user') {
            flushTurn();
        }
        const tokens = summarizeMessage(message);
        totals.compaction += tokens.compaction;
        totals.shell += tokens.shell;
        totals.agents += tokens.agents;
        totals.codemode += tokens.codemode;
        totals.files += tokens.files;
        totals.media += tokens.media;
        totals.chat += tokens.chat;
        totals.reasoning += tokens.reasoning;
        totals.notices += tokens.notices;
        totals.baseline += tokens.baseline;
        for (const key of Object.keys(turnBuckets) as Array<keyof MessageTokens>) {
            turnBuckets[key] += tokens[key];
        }
        turnEstimate += sumMessageTokens(tokens);
        const usage = message?.metadata?.usage;
        const prompt = numberValue(usage, ['promptTokens', 'prompt_tokens', 'input_tokens']);
        if (prompt != null && prompt > 0) {
            turnUsage = usage;
            lastPrompt = prompt;
            const cached = numberValue(usage, ['cachedPromptTokens', 'cached_prompt_tokens']);
            if (cached != null) {
                cacheSeen = true;
                lastCached = cached;
            }
        }
    }
    flushTurn();

    const rawSession = SESSION_BUCKETS.map(def => ({
        id: def.id,
        label: label(def.key, def.fallback),
        color: colorFor(def.id, def.color),
        tokens: totals[def.id]
    })).filter(item => item.tokens > 0);
    const rawSetup: Array<{ id: string; label: string; color: string; tokens: number }> = [
        { id: 'skills', label: label('contextSkills', 'Skills'), color: colorFor('skills', '#c98ab0'), tokens: skillTokens(state || {}) },
        { id: 'cm_catalog', label: label('contextToolCatalog', 'Tool catalog'), color: colorFor('cm_catalog', '#8f9fc9'), tokens: toolCatalogTokens(state || {}) },
        { id: 'mcp', label: label('contextMcp', 'MCP instructions'), color: colorFor('mcp', '#7fb9b0'), tokens: mcpTokens(state || {}) },
        { id: 'agents_local', label: label('contextAgentsDoc', 'AGENTS.md (project)'), color: colorFor('agents_local', '#c9a56a'), tokens: estimateContextTokens(agentsDocText) },
        { id: 'agents_global', label: label('contextAgentsGlobal', 'AGENTS.md (global)'), color: colorFor('agents_global', '#c9a56a'), tokens: estimateContextTokens(agentsGlobalText) },
        { id: 'baseline', label: label('contextSystem', 'System'), color: colorFor('baseline', '#8f8f8f'), tokens: totals.baseline }
    ].filter(item => item.tokens > 0);

    const estimatedTotal = rawSession.reduce((sum, item) => sum + item.tokens, 0)
        + rawSetup.reduce((sum, item) => sum + item.tokens, 0);
    const turnPrompt = Math.max(0, Number(state?.turnTokenUsage?.promptTokens || 0));
    const cumulativePrompt = Math.max(0, Number(state?.tokenUsage?.promptTokens || 0));
    const reportedPrompt = turnPrompt > 0 ? turnPrompt : cumulativePrompt > 0 ? cumulativePrompt : lastPrompt;
    const usedTokens = reportedPrompt > 0 ? reportedPrompt : estimatedTotal;
    let scale = 1;
    let unattributedTokens = 0;
    if (reportedPrompt > 0) {
        if (estimatedTotal <= reportedPrompt) {
            unattributedTokens = reportedPrompt - estimatedTotal;
        } else {
            scale = reportedPrompt / estimatedTotal;
        }
    }
    const scaleRows = <T extends { tokens: number }>(rows: T[]): T[] => rows.map(row => ({
        ...row,
        tokens: Math.max(0, Math.round(row.tokens * scale))
    }));
    let categories = withPercent(scaleRows(rawSession), usedTokens) as AgentWebContextCategory[];
    let setupRows = withPercent(scaleRows(rawSetup), usedTokens) as AgentWebContextSetupRow[];
    categories.sort((a, b) => b.tokens - a.tokens);
    setupRows.sort((a, b) => b.tokens - a.tokens);
    if (unattributedTokens > 0) {
        const already = categories.reduce((sum, item) => sum + item.tokens, 0) + setupRows.reduce((sum, row) => sum + row.tokens, 0);
        const residual = Math.max(0, usedTokens - already);
        unattributedTokens = residual;
        if (residual > 0) {
            setupRows.push({
                id: 'unattributed',
                label: label(UNATTRIBUTED_BUCKET.key, UNATTRIBUTED_BUCKET.fallback),
                color: colorFor('unattributed', UNATTRIBUTED_BUCKET.color),
                tokens: residual,
                percent: usedTokens > 0 ? Math.round(residual / usedTokens * 10000) / 100 : 0
            });
            setupRows.sort((a, b) => b.tokens - a.tokens);
        }
    }

    const windowTokens = Math.max(0, Number(state?.modelContextWindow || 0));
    const usedPercent = windowTokens > 0
        ? Math.min(100, Math.round(usedTokens / windowTokens * 1000) / 10)
        : 0;
    let sumCached = 0;
    let sumPrompt = 0;
    let cacheMissCount = 0;
    let latestCachePct: number | null = null;
    history.forEach((point, index) => {
        if (point.total > 0 && point.cachePct != null) {
            sumPrompt += point.total;
            sumCached += point.cached;
            latestCachePct = point.cachePct;
            if (index > 0 && point.cachePct < 50) {
                cacheMissCount += 1;
            }
        }
    });
    const cacheHitPercent = cacheSeen && sumPrompt > 0
        ? Math.round(sumCached / sumPrompt * 10000) / 100
        : null;
    const peakAdded = history.reduce((max, point) => Math.max(max, point.added), 0);
    const raw = {
        estimated: true,
        usedTokens,
        windowTokens,
        usedPercent,
        reportedPromptTokens: reportedPrompt,
        estimatedTotal,
        unattributedTokens,
        cacheHitPercent,
        cachedTokens: sumCached || (lastCached || 0),
        cacheMissCount,
        categories: categories.map(item => ({ id: item.id, tokens: item.tokens, percent: item.percent })),
        setup: setupRows.map(item => ({ id: item.id, tokens: item.tokens, percent: item.percent })),
        history: history.map(point => ({ index: point.index, added: point.added, total: point.total, cached: point.cached, cachePct: point.cachePct, primaryCategory: point.primaryCategory }))
    };
    return {
        usedTokens,
        windowTokens,
        usedPercent,
        cacheHitPercent,
        cacheTokens: sumCached || (lastCached || 0),
        cacheMissCount,
        estimated: true,
        hasData: usedTokens > 0 || categories.length > 0 || setupRows.length > 0 || history.length > 0,
        categories,
        setupRows,
        unattributedTokens,
        history,
        peakAdded,
        lastCachePct: latestCachePct,
        raw,
        rawText: JSON.stringify(raw, null, 2)
    };
}
