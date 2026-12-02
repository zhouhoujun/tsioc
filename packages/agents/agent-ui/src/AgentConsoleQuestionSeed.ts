import type { AgentConsoleSessionState } from './AgentConsoleSessionState';
import { normalizePendingQuestion } from './AgentConsoleRemoteEventApply';

interface QuestionSeedRpc {
    request(method: string, params?: Record<string, unknown>): Promise<any>;
}

/** Seed pending questions on first SSE connect (missed before the bridge). */
export async function seedAgentConsoleQuestions(
    rpc: QuestionSeedRpc | null | undefined,
    state: AgentConsoleSessionState,
    sessionId: string
): Promise<void> {
    if (!rpc || !sessionId) {
        return;
    }
    try {
        const result = await rpc.request('question.list', { sessionId });
        if (state.sessionId !== sessionId) {
            return;
        }
        const items = Array.isArray(result) ? result : Array.isArray(result?.items) ? result.items : [];
        const now = Date.now();
        const pending = items.filter((item: any) =>
            (item?.status === 'pending' || item?.status == null) &&
            !(Number(item?.expiresAt) && now > Number(item.expiresAt))
        );
        for (const item of pending) {
            const question = normalizePendingQuestion({
                ...(item || {}),
                sessionId: item?.sessionId || sessionId,
                questionId: item?.questionId,
                status: 'pending'
            });
            if (question) {
                state.setPendingQuestion(question);
            }
        }
    } catch {
        return;
    }
}
