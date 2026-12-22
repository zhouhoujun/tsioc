import type { AgentWebContextStats } from './context-panel-stats';

export interface AgentWebContextStatRow {
    id: string;
    label: string;
    value: string;
}

type StatText = (key: string, params?: Record<string, unknown>) => string;

function formatNumber(value: number | null, locale: string): string {
    if (value == null || !Number.isFinite(value)) {
        return '—';
    }
    try {
        return new Intl.NumberFormat(locale).format(value);
    } catch {
        return String(value);
    }
}

function formatPercent(value: number | null, locale: string): string {
    if (value == null || !Number.isFinite(value)) {
        return '—';
    }
    try {
        return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)}%`;
    } catch {
        return `${value}%`;
    }
}

function formatCurrency(value: number, locale: string): string {
    try {
        return new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(value);
    } catch {
        return `$${value.toFixed(2)}`;
    }
}

export function formatAgentWebContextTime(value: number | null, locale: string): string {
    if (!value || !Number.isFinite(value)) {
        return '—';
    }
    try {
        return new Intl.DateTimeFormat(locale, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric'
        }).format(value);
    } catch {
        return new Date(value).toLocaleString();
    }
}

/** Build the opencode Context stats grid rows with locale-aware number formatting. */
export function buildAgentWebContextStatRows(
    stats: AgentWebContextStats,
    text: StatText,
    locale: string
): AgentWebContextStatRow[] {
    const cache = stats.cacheReadTokens == null && stats.cacheWriteTokens == null
        ? '—'
        : `${formatNumber(stats.cacheReadTokens ?? 0, locale)} / ${formatNumber(stats.cacheWriteTokens ?? 0, locale)}`;
    return [
        { id: 'session', label: text('contextStatSession'), value: stats.session || '—' },
        { id: 'messages', label: text('contextStatMessages'), value: formatNumber(stats.messageCount, locale) },
        { id: 'provider', label: text('contextStatProvider'), value: stats.provider || '—' },
        { id: 'model', label: text('contextStatModel'), value: stats.model || '—' },
        { id: 'limit', label: text('contextStatLimit'), value: formatNumber(stats.limit, locale) },
        { id: 'total-tokens', label: text('contextStatTotalTokens'), value: formatNumber(stats.totalTokens, locale) },
        { id: 'usage', label: text('contextStatUsage'), value: formatPercent(stats.usage, locale) },
        { id: 'input-tokens', label: text('contextStatInputTokens'), value: formatNumber(stats.inputTokens, locale) },
        { id: 'output-tokens', label: text('contextStatOutputTokens'), value: formatNumber(stats.outputTokens, locale) },
        { id: 'reasoning-tokens', label: text('contextStatReasoningTokens'), value: formatNumber(stats.reasoningTokens, locale) },
        { id: 'cache-tokens', label: text('contextStatCacheTokens'), value: cache },
        { id: 'user-messages', label: text('contextStatUserMessages'), value: formatNumber(stats.userMessages, locale) },
        { id: 'assistant-messages', label: text('contextStatAssistantMessages'), value: formatNumber(stats.assistantMessages, locale) },
        { id: 'total-cost', label: text('contextStatTotalCost'), value: stats.totalCost == null ? '—' : formatCurrency(stats.totalCost, locale) },
        { id: 'session-created', label: text('contextStatSessionCreated'), value: formatAgentWebContextTime(stats.sessionCreated, locale) },
        { id: 'last-activity', label: text('contextStatLastActivity'), value: formatAgentWebContextTime(stats.lastActivity, locale) }
    ];
}
