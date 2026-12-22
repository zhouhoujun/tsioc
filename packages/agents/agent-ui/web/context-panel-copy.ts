import type { AgentWebContextView } from './context-panel-model';
import { formatContextTokens } from './context-panel-model';

export type AgentWebContextText = (key: string, params?: Record<string, unknown>) => string;

export interface AgentWebContextReconcileNotice {
    kind: 'mismatch' | 'drift';
    message: string;
}

/** Opencode reconciliation warnings: unscaled mismatch or drift-scaled breakdown. */
export function buildAgentWebContextReconcileNotice(
    view: AgentWebContextView,
    text: AgentWebContextText
): AgentWebContextReconcileNotice | null {
    const kind = view.reconcile?.kind;
    const overPct = Math.max(1, Math.round(Number(view.reconcile?.overPct) || 0));
    if (kind === 'mismatch') {
        return { kind, message: text('contextReconcileMismatch', { pct: overPct }) };
    }
    if (kind === 'drift') {
        return { kind, message: text('contextReconcileDrift', { pct: overPct }) };
    }
    return null;
}

/** Tooltip/detail text for the header cache-hit control (opencode cache help). */
export function buildAgentWebContextCacheHelp(
    view: AgentWebContextView,
    text: AgentWebContextText
): string {
    const scope = view.compacted
        ? text('contextCacheScopeCompaction')
        : text('contextCacheScopeSession');
    const requests = text('contextCacheRequests', { count: view.cacheStepCount });
    const header = text('contextCacheHelpHeader', { scope, requests });
    const breakdown = [
        text('contextCacheRead', { tokens: formatContextTokens(view.cacheReadTokens) }),
        text('contextCacheFresh', { tokens: formatContextTokens(view.cacheFreshTokens) }),
        view.cacheWriteTokens > 0 ? text('contextCacheWrite', { tokens: formatContextTokens(view.cacheWriteTokens) }) : ''
    ].filter(Boolean).join(' · ');
    const lastPct = view.lastCachePct == null
        ? '0%'
        : `${String(Math.round(view.lastCachePct * 100) / 100).replace(/\.0+$/, '')}%`;
    const last = view.cacheMissCount > 0
        ? text('contextCacheLastMiss', { percent: lastPct, count: view.cacheMissCount })
        : text('contextCacheLast', { percent: lastPct });
    return [header, breakdown, last].filter(Boolean).join('\n');
}

export function formatAgentWebContextCachePercent(percent: number | null | undefined): string {
    if (percent == null || !Number.isFinite(percent)) {
        return '';
    }
    return `${String(Math.round(percent * 100) / 100).replace(/\.0+$/, '')}%`;
}
