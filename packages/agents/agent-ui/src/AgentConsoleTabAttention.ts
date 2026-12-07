import type { TabItem } from '@tsdi/components/common/tab-bar';

export const tabAttentionLabels = { blocked: 'blocked', error: 'statusError', running: 'tabRunning', unread: 'tabUnread' };

export interface AgentConsoleTabAttention {
    running?: boolean;
    failed?: boolean;
    question?: boolean;
    approvals?: string[];
    unread?: boolean;
}

export interface AgentConsoleTabAttentionEvent {
    type: string;
    approvalId?: string;
    hasPending?: boolean;
}

export function applyAgentConsoleTabAttention(
    host: { sessionTabAttention: Record<string, AgentConsoleTabAttention | undefined> },
    sessionId: string | undefined,
    event: AgentConsoleTabAttentionEvent,
    active: boolean
): void {
    if (!sessionId || sessionId === '__proto__') return;
    const previous = Object.prototype.hasOwnProperty.call(host.sessionTabAttention, sessionId) ? host.sessionTabAttention[sessionId] : undefined;
    const next = reduceAgentConsoleTabAttention(previous, event, active);
    if (next !== previous) host.sessionTabAttention[sessionId] = next;
}

export function reduceAgentConsoleTabAttention(
    previous: AgentConsoleTabAttention | undefined,
    event: AgentConsoleTabAttentionEvent,
    active: boolean
): AgentConsoleTabAttention | undefined {
    const state = previous || {};
    switch (event.type) {
        case 'turn_started': return { ...state, running: true, failed: false, question: false };
        case 'turn_completed':
        case 'turn_cancelled': return { ...state, running: false, unread: !active || state.unread };
        case 'error': return { ...state, running: false, failed: true, unread: !active || state.unread };
        case 'question_requested': return { ...state, question: true };
        case 'question_answered': return { ...state, question: event.hasPending === true };
        case 'approval_requested':
            return event.approvalId && !state.approvals?.includes(event.approvalId)
                ? { ...state, approvals: [...(state.approvals || []), event.approvalId] } : previous;
        case 'approval_completed':
        case 'approval_failed':
            return { ...state, approvals: state.approvals?.filter(id => id !== event.approvalId) };
        default: return previous;
    }
}

export function resolveAgentConsoleTabMark(state?: AgentConsoleTabAttention): Extract<TabItem['state'], keyof typeof tabAttentionLabels> | undefined {
    if (state?.question || state?.approvals?.length) return 'blocked';
    if (state?.failed) return 'error';
    if (state?.running) return 'running';
    if (state?.unread) return 'unread';
    return undefined;
}
