import type { AgentConsoleSessionState } from './AgentConsoleSessionState';

interface ApprovalSeedRpc {
    request(method: string, params?: Record<string, unknown>): Promise<any>;
}

/**
 * Seed pending approvals on SSE connect/reconnect.
 *
 * Approval requests are emitted once on the event stream. A turn can start
 * before the bridge connects (new session, reload, reconnect), so the pending
 * inbox is re-read instead of losing the prompt. Expired rows are dropped and
 * the approval overlay is re-focused unless a blocking layer owns the keyboard.
 */
export async function seedAgentConsoleApprovals(
    rpc: ApprovalSeedRpc | null | undefined,
    state: AgentConsoleSessionState,
    sessionId: string
): Promise<void> {
    if (!rpc || !sessionId) {
        return;
    }
    try {
        const result = await rpc.request('approval.list', { sessionId });
        if (state.sessionId !== sessionId) {
            return;
        }
        const requests = Array.isArray(result?.requests) ? result.requests : [];
        const now = Date.now();
        const pending = requests.filter((request: any) =>
            !(Number(request?.expiresAt) && now > Number(request.expiresAt))
        );
        state.setPendingApprovals(pending as any);
        if (state.pendingApprovals.length) {
            state.requestApprovalAttention();
        }
    } catch {
        return;
    }
}
