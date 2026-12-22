/**
 * Message-to-bucket projection for the Context workbench view.
 *
 * Mirrors the opencode Context ledger: every visible message, reasoning block,
 * tool call/result and image becomes a per-bucket item so the UI can drill down
 * into the largest contributors, while assistant usage metadata produces the
 * per-step prompt / cache timeline and the measured active prompt.
 */
export interface AgentWebContextLabel {
    (key: string, fallback: string, params?: Record<string, unknown>): string;
}

export interface AgentWebContextBucketItem {
    id: string;
    label: string;
    tokens: number;
    chars: number;
    kind: string;
    messageId?: string;
    toolName?: string;
}

export interface MessageTokens {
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

export type ContextBucketId = keyof MessageTokens;

export interface AgentWebContextMessageSummary {
    tokens: MessageTokens;
    items: Partial<Record<ContextBucketId, AgentWebContextBucketItem[]>>;
}

export interface AgentWebContextStep {
    index: number;
    prompt: number;
    added: number;
    delta: number;
    cached: number;
    cacheRead: number;
    cacheWrite: number;
    input: number;
    cachePct: number | null;
    primaryCategory?: string;
}

export interface AgentWebContextUsageSummary {
    boundary: number;
    totals: MessageTokens;
    items: Partial<Record<ContextBucketId, AgentWebContextBucketItem[]>>;
    steps: AgentWebContextStep[];
    measuredPrompt: number;
    cacheSeen: boolean;
    cacheRead: number;
    cacheWrite: number;
    cacheFresh: number;
    cacheStepCount: number;
    cacheMissCount: number;
    cacheHitPercent: number | null;
    lastCachePct: number | null;
    coldStart: boolean;
}

const PROMPT_KEYS = ['promptTokens', 'prompt_tokens', 'input_tokens'];
const COMPLETION_KEYS = ['completionTokens', 'completion_tokens', 'output_tokens'];
const REASONING_KEYS = ['reasoningTokens', 'reasoning_tokens'];
const CACHE_READ_KEYS = ['cachedPromptTokens', 'cached_prompt_tokens', 'cacheReadTokens', 'cache_read_input_tokens'];
const CACHE_WRITE_KEYS = ['cacheWriteTokens', 'cacheCreationPromptTokens', 'cache_creation_input_tokens'];

const SHELL_TOOL = /^(terminal|shell|bash|exec|command|run_?command|sh)$/i;
const AGENT_TOOL = /^(?:spawn_agent|delegate|subagent|agent_?task|sub_?agent|task)$/i;
const FILE_TOOL = /(?:^|_)(?:read|write|edit|apply|delete|remove|move|rename|list|grep|glob|search|file|patch)(?:_|$)|^(?:read_file|write_file|edit_file|apply_patch)$/i;

export function emptyMessageTokens(): MessageTokens {
    return { compaction: 0, shell: 0, agents: 0, codemode: 0, files: 0, media: 0, chat: 0, reasoning: 0, notices: 0, baseline: 0 };
}

export function estimateContextTokens(value: unknown): number {
    const text = typeof value === 'string' ? value : JSON.stringify(value ?? '');
    return text ? Math.ceil(text.length / 4) : 0;
}

export function messageText(message: any): string {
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

export function toolKind(name: string): 'shell' | 'files' | 'agents' | 'codemode' {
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

function snippet(value: string, max = 56): string {
    const text = String(value || '').replace(/\s+/g, ' ').trim();
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function firstNumber(source: any, keys: string[]): number | undefined {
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

function hasOwn(source: any, key: string): boolean {
    return !!source && typeof source === 'object' && Object.prototype.hasOwnProperty.call(source, key);
}

function hasUsageNumbers(usage: any): boolean {
    return !!usage && typeof usage === 'object' && (
        firstNumber(usage, PROMPT_KEYS) != null
        || firstNumber(usage, COMPLETION_KEYS) != null
        || firstNumber(usage, REASONING_KEYS) != null
        || firstNumber(usage, CACHE_READ_KEYS) != null
        || firstNumber(usage, CACHE_WRITE_KEYS) != null
    );
}

export interface AgentWebContextMessageUsage {
    prompt: number;
    input: number;
    output: number;
    reasoning: number;
    cacheRead: number;
    cacheWrite: number;
    cacheSeen: boolean;
    provider: string;
    model: string;
}

export function readMessageUsage(message: any): AgentWebContextMessageUsage | null {
    const metadata = message?.metadata;
    const usage = metadata?.usage;
    const providerUsage = metadata?.providerUsage;
    if (!hasUsageNumbers(usage) && !hasUsageNumbers(providerUsage)) {
        return null;
    }
    const promptTokens = firstNumber(usage, PROMPT_KEYS) ?? firstNumber(providerUsage, PROMPT_KEYS) ?? 0;
    const cacheRead = firstNumber(usage, CACHE_READ_KEYS)
        ?? firstNumber(providerUsage, CACHE_READ_KEYS)
        ?? firstNumber(providerUsage?.prompt_tokens_details, ['cached_tokens'])
        ?? 0;
    const cacheWrite = firstNumber(usage, CACHE_WRITE_KEYS)
        ?? firstNumber(providerUsage, CACHE_WRITE_KEYS)
        ?? 0;
    const cacheSeen = firstNumber(usage, CACHE_READ_KEYS) != null
        || firstNumber(usage, CACHE_WRITE_KEYS) != null
        || firstNumber(providerUsage, CACHE_READ_KEYS) != null
        || firstNumber(providerUsage, CACHE_WRITE_KEYS) != null
        || firstNumber(providerUsage?.prompt_tokens_details, ['cached_tokens']) != null;
    // Anthropic reports `input_tokens` without cache read/creation; OpenAI's
    // `prompt_tokens` already includes cached tokens, so only sum when additive.
    const additiveCache = (hasOwn(providerUsage, 'input_tokens') && !hasOwn(providerUsage, 'prompt_tokens'))
        || hasOwn(providerUsage, 'cache_read_input_tokens')
        || hasOwn(providerUsage, 'cache_creation_input_tokens')
        || String(metadata?.provider || '').toLowerCase() === 'anthropic';
    const prompt = additiveCache
        ? Math.max(0, promptTokens) + Math.max(0, cacheRead) + Math.max(0, cacheWrite)
        : Math.max(Math.max(0, promptTokens), Math.max(0, cacheRead) + Math.max(0, cacheWrite));
    const output = firstNumber(usage, COMPLETION_KEYS) ?? firstNumber(providerUsage, COMPLETION_KEYS) ?? 0;
    const reasoning = firstNumber(usage, REASONING_KEYS)
        ?? firstNumber(providerUsage, REASONING_KEYS)
        ?? firstNumber(providerUsage?.completion_tokens_details, ['reasoning_tokens'])
        ?? firstNumber(providerUsage?.output_tokens_details, ['reasoning_tokens'])
        ?? 0;
    return {
        prompt,
        input: Math.max(0, prompt - cacheRead - cacheWrite),
        output,
        reasoning,
        cacheRead: Math.max(0, cacheRead),
        cacheWrite: Math.max(0, cacheWrite),
        cacheSeen,
        provider: typeof metadata?.provider === 'string' ? metadata.provider.trim() : '',
        model: typeof metadata?.model === 'string' ? metadata.model.trim() : ''
    };
}

export function summarizeMessage(
    message: any,
    index: number,
    label: AgentWebContextLabel
): AgentWebContextMessageSummary {
    const tokens = emptyMessageTokens();
    const items: Partial<Record<ContextBucketId, AgentWebContextBucketItem[]>> = {};
    if (!message || typeof message !== 'object') {
        return { tokens, items };
    }
    const idBase = `m${index}`;
    const messageId = String(message?.id || '') || undefined;
    const add = (bucket: ContextBucketId, itemLabel: string, kind: string, tokenCount: number, chars: number, toolName?: string) => {
        if (tokenCount <= 0 && kind !== 'image') {
            return;
        }
        tokens[bucket] += tokenCount;
        const list = items[bucket] || (items[bucket] = []);
        list.push({
            id: `${idBase}-${bucket}-${list.length}`,
            label: itemLabel,
            tokens: tokenCount,
            chars,
            kind,
            ...(messageId ? { messageId } : {}),
            ...(toolName ? { toolName } : {})
        });
    };
    const role = String(message.role || '');
    const text = messageText(message);
    const thinking = String(message.metadata?.reasoningContent || '');
    const parts = Array.isArray(message.parts) ? message.parts : [];
    if (role === 'system') {
        const isCompaction = !!message.metadata?.compactionSummary || /^\[Context Summary/.test(text);
        if (isCompaction) {
            add('compaction', snippet(text) || label('contextCompaction', 'Checkpoint'), 'compaction', estimateContextTokens(text), text.length);
        } else if (message.metadata?.kind === 'notice' || message.name === 'notice') {
            add('notices', snippet(text) || label('contextNotices', 'Notices'), 'notice', estimateContextTokens(text), text.length);
        } else {
            add('baseline', snippet(text) || label('contextSystem', 'System'), 'system', estimateContextTokens(text), text.length);
        }
    } else if (role === 'tool') {
        const kind = toolKind(message.name);
        const name = String(message.name || 'tool');
        add(kind, snippet(text) ? `${name}: ${snippet(text)}` : name, 'tool-result', estimateContextTokens(text), text.length, name);
    } else {
        if (text) {
            add('chat', snippet(text) || role, role === 'assistant' ? 'assistant' : 'user', estimateContextTokens(text), text.length);
        }
        if (thinking) {
            add('reasoning', snippet(thinking) || label('contextThinking', 'Thinking'), 'thinking', estimateContextTokens(thinking), thinking.length);
        }
        const toolCalls = Array.isArray(message.metadata?.toolCalls) ? message.metadata.toolCalls : [];
        for (const call of toolCalls) {
            const kind = toolKind(call?.name);
            const name = String(call?.name || 'tool');
            const input = call?.input === undefined ? '' : call.input;
            const raw = typeof input === 'string' ? input : JSON.stringify(input ?? '');
            const tokenCount = estimateContextTokens({ name: call?.name || '', input });
            add(kind, snippet(raw) ? `${name} ${snippet(raw)}` : name, 'tool-call', tokenCount, raw.length + name.length, name);
        }
        let imageIndex = 0;
        for (const part of parts) {
            if (part?.type !== 'image') {
                continue;
            }
            imageIndex += 1;
            add('media', `${label('contextImages', 'Images')} ${imageIndex}`, 'image', 1200, 0);
        }
    }
    return { tokens, items };
}

export function computeCompactionBoundary(messages: any[]): number {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index];
        if (message?.metadata?.compactionSummary
            || (String(message?.role || '') === 'system' && /^\[Context Summary/.test(String(message?.content || '')))) {
            return index;
        }
    }
    return 0;
}

function mergeItems(
    target: Partial<Record<ContextBucketId, AgentWebContextBucketItem[]>>,
    source: Partial<Record<ContextBucketId, AgentWebContextBucketItem[]>>
): void {
    for (const key of Object.keys(source) as ContextBucketId[]) {
        const list = source[key];
        if (!list || !list.length) {
            continue;
        }
        const existing = target[key] || (target[key] = []);
        existing.push(...list);
    }
}

function pickPrimary(tokens: MessageTokens): string | undefined {
    let best: string | undefined;
    let bestValue = 0;
    for (const key of Object.keys(tokens) as ContextBucketId[]) {
        if (key === 'baseline') {
            continue;
        }
        if (tokens[key] > bestValue) {
            bestValue = tokens[key];
            best = key;
        }
    }
    if (best) {
        return best;
    }
    for (const key of Object.keys(tokens) as ContextBucketId[]) {
        if (tokens[key] > bestValue) {
            bestValue = tokens[key];
            best = key;
        }
    }
    return best;
}

export function buildContextUsage(messages: any[], label: AgentWebContextLabel): AgentWebContextUsageSummary {
    const boundary = computeCompactionBoundary(messages);
    const totals = emptyMessageTokens();
    const items: Partial<Record<ContextBucketId, AgentWebContextBucketItem[]>> = {};
    const steps: AgentWebContextStep[] = [];
    const pending = emptyMessageTokens();
    let previousPrompt = 0;
    let measuredPrompt = 0;
    let cacheSeen = false;
    let cacheRead = 0;
    let cacheWrite = 0;
    let cacheFresh = 0;
    for (let index = boundary; index < messages.length; index += 1) {
        const message = messages[index];
        const summary = summarizeMessage(message, index, label);
        for (const key of Object.keys(summary.tokens) as ContextBucketId[]) {
            totals[key] += summary.tokens[key];
            pending[key] += summary.tokens[key];
        }
        mergeItems(items, summary.items);
        const usage = readMessageUsage(message);
        if (!usage) {
            continue;
        }
        if (usage.cacheSeen) {
            cacheSeen = true;
            cacheRead += usage.cacheRead;
            cacheWrite += usage.cacheWrite;
            cacheFresh += usage.input;
        }
        if (String(message?.role || '') !== 'assistant' || usage.prompt <= 0) {
            continue;
        }
        const delta = usage.prompt - previousPrompt;
        const cachePct = usage.prompt > 0 ? Math.round(usage.cacheRead / usage.prompt * 10000) / 100 : null;
        steps.push({
            index: steps.length + 1,
            prompt: usage.prompt,
            added: Math.max(0, delta),
            delta,
            cached: usage.cacheRead,
            cacheRead: usage.cacheRead,
            cacheWrite: usage.cacheWrite,
            input: usage.input,
            cachePct,
            primaryCategory: pickPrimary(pending)
        });
        previousPrompt = usage.prompt;
        measuredPrompt = usage.prompt;
        for (const key of Object.keys(pending) as ContextBucketId[]) {
            pending[key] = 0;
        }
    }
    const cacheDenom = cacheFresh + cacheRead + cacheWrite;
    const cacheHitPercent = cacheSeen && cacheDenom > 0
        ? Math.round(cacheRead / cacheDenom * 10000) / 100
        : null;
    const cacheMissCount = steps.reduce((count, step, index) => (
        index > 0 && step.prompt > 0 && (step.cacheRead / step.prompt) < 0.5 ? count + 1 : count
    ), 0);
    const lastStep = steps.length ? steps[steps.length - 1] : null;
    return {
        boundary,
        totals,
        items,
        steps,
        measuredPrompt,
        cacheSeen,
        cacheRead,
        cacheWrite,
        cacheFresh,
        cacheStepCount: steps.length,
        cacheMissCount,
        cacheHitPercent,
        lastCachePct: lastStep?.cachePct ?? null,
        coldStart: cacheSeen && !!lastStep && lastStep.prompt > 0 && lastStep.cacheRead <= 0
    };
}
