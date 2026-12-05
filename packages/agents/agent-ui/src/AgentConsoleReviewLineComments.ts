import type {
    AgentConsoleReviewLineComment,
    AgentConsoleReviewLineCommentInput,
    AgentConsoleSessionState
} from './AgentConsoleSessionState';

/** Line-comment projections persisted through the session review store. */

export function getReviewLineCommentsForFile(
    state: AgentConsoleSessionState,
    path: string
): AgentConsoleReviewLineComment[] {
    const filePath = String(path || '').trim();
    if (!filePath) {
        return [];
    }
    return (state.reviewLineComments || [])
        .filter(comment => comment.path === filePath)
        .slice()
        .sort((left, right) => left.startLine - right.startLine || left.endLine - right.endLine);
}

export function upsertReviewLineComment(
    state: AgentConsoleSessionState,
    comment: AgentConsoleReviewLineComment
): void {
    if (!comment?.id) {
        return;
    }
    const existing = (state.reviewLineComments || []).some(item => item.id === comment.id);
    state.reviewLineComments = existing
        ? state.reviewLineComments.map(item => item.id === comment.id ? comment : item)
        : [...state.reviewLineComments, comment];
}

export function removeReviewLineComment(
    state: AgentConsoleSessionState,
    id: string
): void {
    const commentId = String(id || '').trim();
    if (!commentId) {
        return;
    }
    state.reviewLineComments = state.reviewLineComments.filter(comment => comment.id !== commentId);
}

/** Local guard so the UI rejects empty or inverted ranges before RPC round-trips. */
export function normalizeReviewLineCommentInput(
    input: AgentConsoleReviewLineCommentInput
): { ok: true; value: AgentConsoleReviewLineCommentInput & { startLine: number; endLine: number; body: string; side: 'old' | 'new' | 'both' } } | { ok: false; error: 'path' | 'body' | 'range' } {
    const path = String(input?.path || '').trim();
    if (!path) {
        return { ok: false, error: 'path' };
    }
    const body = String(input?.body || '').trim();
    if (!body) {
        return { ok: false, error: 'body' };
    }
    const startLine = Math.trunc(Number(input?.startLine));
    const endLine = Math.trunc(Number(input?.endLine ?? input?.startLine));
    if (!Number.isFinite(startLine) || !Number.isFinite(endLine) || startLine < 1 || endLine < startLine) {
        return { ok: false, error: 'range' };
    }
    return {
        ok: true,
        value: {
            id: input.id ? String(input.id).trim() : undefined,
            path,
            startLine,
            endLine,
            side: input.side === 'old' || input.side === 'both' ? input.side : 'new',
            body,
            workspace: input.workspace ? String(input.workspace).trim() : undefined
        }
    };
}
