import type { AgentConsoleSessionState, AgentConsoleSessionItem } from './AgentConsoleSessionState';
import { resolveSessionProjectKey } from './AgentConsoleProjectProjection';

export function resolveAgentConsoleSessionTabs(state: AgentConsoleSessionState): AgentConsoleSessionItem[] {
    const sessions = (state.sessions || []).filter(session => session && session.id);
    const anchor = sessions.find(session => session.id === state.sessionId)
        || sessions.find(session => session.current);
    const projectKey = anchor ? resolveSessionProjectKey(anchor) : '';
    const scoped = projectKey
        ? sessions.filter(session => resolveSessionProjectKey(session) === projectKey)
        : sessions;
    const openIds = (state.openSessionIds || []).filter(Boolean);
    if (!openIds.length) {
        return scoped;
    }
    const open = new Set(openIds);
    const visible = scoped.filter(session => open.has(session.id) || session.id === state.sessionId);
    if (!visible.length) {
        return scoped;
    }
    const order = new Map(openIds.map((id, index) => [id, index]));
    return visible.sort((left, right) => {
        const leftOrder = order.has(left.id) ? order.get(left.id)! : Number.MAX_SAFE_INTEGER;
        const rightOrder = order.has(right.id) ? order.get(right.id)! : Number.MAX_SAFE_INTEGER;
        return leftOrder - rightOrder;
    });
}

/** Human session title shared by tabs, the status rail and pickers. */
export function resolveAgentConsoleSessionTitle(
    session: Partial<AgentConsoleSessionItem> | undefined,
    untitled: string,
    maxLength = 22
): string {
    const id = String(session?.id || '');
    const candidate = [session?.title, session?.summary, session?.focusSummary, session?.rootRequest]
        .map(value => String(value || '').replace(/\s+/g, ' ').trim())
        .find(value => value && value !== id);
    const title = candidate || untitled;
    return title.length > maxLength ? `${title.slice(0, Math.max(1, maxLength - 1))}…` : title;
}
