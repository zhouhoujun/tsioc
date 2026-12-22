/**
 * Context-usage projection for the browser Context workbench view.
 *
 * Follows opencode's active-context model: the measured prompt comes from the
 * latest assistant step after the last completed compaction (never the
 * cumulative session token counter), buckets follow opencode's Session /
 * Setup & rules ledger with per-bucket drilldown items, steps track each
 * assistant call for the Added/Total/Cache timeline, and reconciliation mirrors
 * opencode's under / tolerance / drift / mismatch rules against the provider
 * prompt total.
 */
import {
    buildContextUsage,
    emptyMessageTokens,
    estimateContextTokens,
    messageText,
    summarizeMessage,
    type AgentWebContextBucketItem,
    type AgentWebContextLabel,
    type ContextBucketId,
    type MessageTokens
} from './context-panel-buckets';

export { estimateContextTokens };
export type { AgentWebContextBucketItem, AgentWebContextLabel };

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
    count: number;
    items: AgentWebContextBucketItem[];
}

export interface AgentWebContextSetupRow {
    id: string;
    label: string;
    tokens: number;
    percent: number;
    color: string;
    count: number;
    items: AgentWebContextBucketItem[];
}

export interface AgentWebContextHistoryPoint {
    index: number;
    added: number;
    total: number;
    cached: number;
    cachePct: number | null;
    primaryCategory?: string;
}

export type AgentWebContextReconcileKind = 'no_request' | 'under' | 'tolerance' | 'drift' | 'mismatch';

export interface AgentWebContextReconcile {
    kind: AgentWebContextReconcileKind;
    overPct: number;
    residualTokens: number;
}

export interface AgentWebContextView {
    usedTokens: number;
    windowTokens: number;
    usedPercent: number;
    overLimit: boolean;
    cacheHitPercent: number | null;
    cacheTokens: number;
    cacheReadTokens: number;
    cacheFreshTokens: number;
    cacheWriteTokens: number;
    cacheStepCount: number;
    cacheMissCount: number;
    cacheLow: boolean;
    coldStart: boolean;
    lastCachePct: number | null;
    estimated: boolean;
    compacted: boolean;
    hasData: boolean;
    categories: AgentWebContextCategory[];
    setupRows: AgentWebContextSetupRow[];
    unattributedTokens: number;
    reconcile: AgentWebContextReconcile;
    history: AgentWebContextHistoryPoint[];
    peakAdded: number;
    raw: Record<string, any>;
    rawText: string;
}

export type AgentWebContextAddedMode = 'added' | 'total' | 'cache';

export interface AgentWebContextPalette {
    categoryColors?: Record<string, string>;
}

interface BucketDef {
    id: string;
    key: string;
    fallback: string;
    color: string;
}

const SESSION_BUCKETS: Array<BucketDef & { id: ContextBucketId }> = [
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

function computeReconcile(measured: number, estimatedTotal: number): AgentWebContextReconcile {
    if (measured <= 0) {
        return { kind: 'no_request', overPct: 0, residualTokens: 0 };
    }
    if (estimatedTotal <= measured) {
        return { kind: 'under', overPct: 0, residualTokens: measured - estimatedTotal };
    }
    const over = (estimatedTotal - measured) / measured;
    const overPct = Math.max(1, Math.round(over * 100));
    if (over <= 0.05) {
        return { kind: 'tolerance', overPct, residualTokens: 0 };
    }
    if (over <= 0.15) {
        return { kind: 'drift', overPct, residualTokens: 0 };
    }
    return { kind: 'mismatch', overPct, residualTokens: 0 };
}

interface SetupResult {
    tokens: number;
    items: AgentWebContextBucketItem[];
}

function setupItem(id: string, label: string, kind: string, text: string, tokens?: number, chars?: number): AgentWebContextBucketItem {
    return {
        id,
        label,
        kind,
        tokens: tokens ?? estimateContextTokens(text),
        chars: chars ?? String(text || '').length
    };
}

function skillSetup(state: AgentWebContextSourceState, label: AgentWebContextLabel): SetupResult {
    const catalog = Array.isArray(state.mentionCatalog) ? state.mentionCatalog.filter((item: any) => item?.kind === 'skill') : [];
    if (catalog.length) {
        const items = catalog.map((item: any, index: number) => {
            const text = `${item?.id || ''} ${item?.title || ''} ${item?.description || ''}`;
            return setupItem(`skill-${index}`, String(item?.title || item?.id || label('contextSkills', 'Skills')), 'skill', text);
        });
        return { tokens: items.reduce((sum, item) => sum + item.tokens, 0), items };
    }
    const skills = Array.isArray(state.settingsSkills) ? state.settingsSkills : [];
    const items = skills.map((item, index) => {
        const text = `${item?.id || ''} ${item?.summary || ''}`;
        return setupItem(`skill-${index}`, String(item?.summary || item?.id || label('contextSkills', 'Skills')), 'skill', text);
    });
    return { tokens: items.reduce((sum, item) => sum + item.tokens, 0), items };
}

function mcpSetup(state: AgentWebContextSourceState, label: AgentWebContextLabel): SetupResult {
    if (typeof state.mcpInstructions === 'string' && state.mcpInstructions.trim()) {
        const item = setupItem('mcp-instructions', label('contextMcp', 'MCP instructions'), 'mcp', state.mcpInstructions);
        return { tokens: item.tokens, items: [item] };
    }
    const servers = Array.isArray(state.settingsMcpServers) ? state.settingsMcpServers : [];
    if (servers.length) {
        const items = servers.map((server, index) => {
            const text = `${server?.id || ''} ${server?.title || ''} ${(server?.allowedTools || []).join(' ')}`;
            return setupItem(`mcp-${index}`, String(server?.title || server?.id || label('contextMcp', 'MCP instructions')), 'mcp', text);
        });
        return { tokens: items.reduce((sum, item) => sum + item.tokens, 0), items };
    }
    const tools = Array.isArray(state.tools) ? state.tools : [];
    const mcpTools = tools.filter((tool: any) => /mcp/i.test(`${tool?.toolset || ''} ${tool?.name || ''}`));
    const items = mcpTools.map((tool: any, index) => setupItem(
        `mcp-tool-${index}`,
        String(tool?.name || label('contextMcp', 'MCP instructions')),
        'mcp',
        String(tool?.name || '')
    ));
    return { tokens: items.reduce((sum, item) => sum + item.tokens, 0), items };
}

function toolCatalogSetup(state: AgentWebContextSourceState, label: AgentWebContextLabel): SetupResult {
    const report = Math.max(0, Number(state.toolSchemaReport?.estimatedTokens || 0));
    const tools = Array.isArray(state.tools) ? state.tools : [];
    if (report > 0) {
        const count = Math.max(0, Number(state.toolSchemaReport?.count || 0));
        const itemLabel = label('contextToolCatalogItem', `Tool definitions (${count})`, { count });
        return {
            tokens: report,
            items: [setupItem('tool-catalog', itemLabel, 'tools', '', report, Math.max(0, Number(state.toolSchemaReport?.chars || 0)))]
        };
    }
    if (!tools.length) {
        return { tokens: 0, items: [] };
    }
    const text = tools.map((tool: any) => `${tool?.name || ''} ${tool?.toolset || ''}`).join('\n');
    const itemLabel = label('contextToolCatalogItem', `Tool definitions (${tools.length})`, { count: tools.length });
    const item = setupItem('tool-catalog', itemLabel, 'tools', text);
    return { tokens: item.tokens, items: [item] };
}

function documentSetup(id: string, key: string, fallback: string, text: string, label: AgentWebContextLabel): SetupResult {
    if (!text) {
        return { tokens: 0, items: [] };
    }
    const item = setupItem(id, label(key, fallback), 'document', text);
    return { tokens: item.tokens, items: [item] };
}

function buildEstimatedHistory(messages: any[], label: AgentWebContextLabel): AgentWebContextHistoryPoint[] {
    const history: AgentWebContextHistoryPoint[] = [];
    const turnBuckets = emptyMessageTokens();
    let previousTotal = 0;
    let turnEstimate = 0;
    const flush = () => {
        if (turnEstimate <= 0) {
            return;
        }
        const candidates = (Object.keys(turnBuckets) as ContextBucketId[])
            .filter(id => id !== 'baseline' && turnBuckets[id] > 0);
        const pool = candidates.length ? candidates : (Object.keys(turnBuckets) as ContextBucketId[]).filter(id => turnBuckets[id] > 0);
        pool.sort((a, b) => turnBuckets[b] - turnBuckets[a]);
        const total = previousTotal + turnEstimate;
        history.push({
            index: history.length + 1,
            added: turnEstimate,
            total,
            cached: 0,
            cachePct: null,
            ...(pool[0] ? { primaryCategory: pool[0] } : {})
        });
        previousTotal = total;
        turnEstimate = 0;
        for (const key of Object.keys(turnBuckets) as ContextBucketId[]) {
            turnBuckets[key] = 0;
        }
    };
    for (let index = 0; index < messages.length; index += 1) {
        const message = messages[index];
        if (String(message?.role || '') === 'user') {
            flush();
        }
        const summary = summarizeMessage(message, index, label);
        for (const key of Object.keys(summary.tokens) as ContextBucketId[]) {
            turnBuckets[key] += summary.tokens[key];
        }
        turnEstimate += sumMessageTokens(summary.tokens);
    }
    flush();
    return history;
}

export function buildAgentWebContextView(
    state: AgentWebContextSourceState | null | undefined,
    label: AgentWebContextLabel,
    agentsDocText = '',
    agentsGlobalText = '',
    palette?: AgentWebContextPalette
): AgentWebContextView {
    const messages = Array.isArray(state?.messages) ? state.messages : [];
    const usage = buildContextUsage(messages, label);
    const colorFor = (id: string, fallback: string): string => palette?.categoryColors?.[id] || fallback;
    const itemsFor = (id: ContextBucketId): AgentWebContextBucketItem[] => usage.items[id] || [];
    const rawSession = SESSION_BUCKETS.map(def => {
        const items = itemsFor(def.id);
        return {
            id: def.id,
            label: label(def.key, def.fallback),
            color: colorFor(def.id, def.color),
            tokens: usage.totals[def.id],
            count: items.length,
            items
        };
    }).filter(item => item.tokens > 0);

    const skills = skillSetup(state || {}, label);
    const mcp = mcpSetup(state || {}, label);
    const toolCatalog = toolCatalogSetup(state || {}, label);
    const agentsLocal = documentSetup('agents-local', 'contextAgentsDoc', 'AGENTS.md (project)', agentsDocText, label);
    const agentsGlobal = documentSetup('agents-global', 'contextAgentsGlobal', 'AGENTS.md (global)', agentsGlobalText, label);
    const baselineItems = itemsFor('baseline');
    const setupData: Record<string, { tokens: number; items: AgentWebContextBucketItem[] }> = {
        skills,
        cm_catalog: toolCatalog,
        mcp,
        agents_local: agentsLocal,
        agents_global: agentsGlobal,
        baseline: { tokens: usage.totals.baseline, items: baselineItems }
    };
    const rawSetup = SETUP_BUCKETS.map(def => {
        const data = setupData[def.id] || { tokens: 0, items: [] };
        return {
            id: def.id,
            label: label(def.key, def.fallback),
            color: colorFor(def.id, def.color),
            tokens: data.tokens,
            count: data.items.length,
            items: data.items
        };
    }).filter(item => item.tokens > 0);

    const estimatedTotal = rawSession.reduce((sum, item) => sum + item.tokens, 0)
        + rawSetup.reduce((sum, item) => sum + item.tokens, 0);
    const livePrompt = Math.max(0, Number(state?.turnTokenUsage?.promptTokens || 0));
    const measured = Math.max(usage.measuredPrompt, livePrompt);
    const reconcile = computeReconcile(measured, estimatedTotal);
    const usedTokens = measured > 0 ? measured : estimatedTotal;
    const scale = measured > 0 && estimatedTotal > 0
        && (reconcile.kind === 'tolerance' || reconcile.kind === 'drift')
        ? measured / estimatedTotal
        : 1;
    const scaleRows = <T extends { tokens: number }>(rows: T[]): T[] => rows.map(row => ({
        ...row,
        tokens: Math.max(0, Math.round(row.tokens * scale))
    }));
    const denominator = measured > 0 && reconcile.kind !== 'mismatch' ? measured : Math.max(estimatedTotal, 1);
    const categories = withPercent(scaleRows(rawSession), denominator) as AgentWebContextCategory[];
    const setupRows = withPercent(scaleRows(rawSetup), denominator) as AgentWebContextSetupRow[];
    categories.sort((a, b) => b.tokens - a.tokens);
    setupRows.sort((a, b) => b.tokens - a.tokens);
    let unattributedTokens = reconcile.kind === 'under' ? reconcile.residualTokens : 0;
    if (unattributedTokens > 0) {
        setupRows.push({
            id: 'unattributed',
            label: label(UNATTRIBUTED_BUCKET.key, UNATTRIBUTED_BUCKET.fallback),
            color: colorFor('unattributed', UNATTRIBUTED_BUCKET.color),
            tokens: unattributedTokens,
            count: 0,
            items: [],
            percent: measured > 0 ? Math.round(unattributedTokens / measured * 10000) / 100 : 0
        });
        setupRows.sort((a, b) => b.tokens - a.tokens);
    }

    const windowTokens = Math.max(0, Number(state?.modelContextWindow || 0));
    const usedPercent = windowTokens > 0
        ? Math.round(usedTokens / windowTokens * 1000) / 10
        : 0;
    const history: AgentWebContextHistoryPoint[] = usage.steps.length
        ? usage.steps.map(step => ({
            index: step.index,
            added: step.added,
            total: step.prompt,
            cached: step.cached,
            cachePct: step.cachePct,
            ...(step.primaryCategory ? { primaryCategory: step.primaryCategory } : {})
        }))
        : buildEstimatedHistory(messages.slice(usage.boundary), label);
    const peakAdded = history.reduce((max, point) => Math.max(max, point.added), 0);
    const cacheHitPercent = usage.cacheHitPercent;
    const estimated = !(measured > 0);
    const compacted = usage.boundary > 0;
    const raw = {
        estimated,
        compacted,
        usedTokens,
        windowTokens,
        usedPercent,
        measuredPromptTokens: measured,
        reportedPromptTokens: measured,
        estimatedTotal,
        unattributedTokens,
        reconcile: { kind: reconcile.kind, overPct: reconcile.overPct, residualTokens: reconcile.residualTokens, scale },
        cacheHitPercent,
        cachedTokens: usage.cacheRead,
        cacheReadTokens: usage.cacheRead,
        cacheFreshTokens: usage.cacheFresh,
        cacheWriteTokens: usage.cacheWrite,
        cacheStepCount: usage.cacheStepCount,
        cacheMissCount: usage.cacheMissCount,
        coldStart: usage.coldStart,
        categories: categories.map(item => ({
            id: item.id,
            tokens: item.tokens,
            percent: item.percent,
            count: item.count,
            items: item.items.map(entry => ({ label: entry.label, tokens: entry.tokens, chars: entry.chars, kind: entry.kind }))
        })),
        setup: setupRows.map(item => ({
            id: item.id,
            tokens: item.tokens,
            percent: item.percent,
            count: item.count,
            items: item.items.map(entry => ({ label: entry.label, tokens: entry.tokens, chars: entry.chars, kind: entry.kind }))
        })),
        steps: usage.steps.map(step => ({ ...step })),
        history: history.map(point => ({
            index: point.index,
            added: point.added,
            total: point.total,
            cached: point.cached,
            cachePct: point.cachePct,
            primaryCategory: point.primaryCategory
        }))
    };
    return {
        usedTokens,
        windowTokens,
        usedPercent,
        overLimit: windowTokens > 0 && usedTokens > windowTokens,
        cacheHitPercent,
        cacheTokens: usage.cacheRead,
        cacheReadTokens: usage.cacheRead,
        cacheFreshTokens: usage.cacheFresh,
        cacheWriteTokens: usage.cacheWrite,
        cacheStepCount: usage.cacheStepCount,
        cacheMissCount: usage.cacheMissCount,
        cacheLow: usage.cacheStepCount >= 3 && cacheHitPercent != null && cacheHitPercent < 50,
        coldStart: usage.coldStart,
        lastCachePct: usage.lastCachePct,
        estimated,
        compacted,
        hasData: usedTokens > 0 || categories.length > 0 || setupRows.length > 0 || history.length > 0,
        categories,
        setupRows,
        unattributedTokens,
        reconcile: { kind: reconcile.kind, overPct: reconcile.overPct, residualTokens: reconcile.residualTokens },
        history,
        peakAdded,
        raw,
        rawText: JSON.stringify(raw, null, 2)
    };
}
