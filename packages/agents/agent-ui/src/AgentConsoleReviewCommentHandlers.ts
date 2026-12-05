/**
 * Session-scoped line review comments.
 *
 * Comments live in gateway session memory (see `review.comments.*`), filtered by
 * the console workspace so a project cannot see another project's comments.
 */
export interface ReviewCommentHandlerContext {
    appRpc: { request(method: string, payload?: Record<string, any>, context?: any): Promise<any> } | null | undefined;
    state: {
        sessionId: string;
        workspace?: string;
        reviewLineComments?: any[];
    };
}

export async function loadReviewLineCommentsForScope(ctx: ReviewCommentHandlerContext): Promise<void> {
    if (!ctx.appRpc) {
        return;
    }
    const sessionId = String(ctx.state.sessionId || '').trim();
    if (!sessionId) {
        return;
    }
    const response = await ctx.appRpc.request('review.comments.list', {
        sessionId,
        workspace: String(ctx.state.workspace || '').trim()
    });
    ctx.state.reviewLineComments = Array.isArray(response?.comments) ? response.comments : [];
}

export async function saveReviewLineCommentToSession(
    ctx: ReviewCommentHandlerContext,
    comment: Record<string, any>
): Promise<Record<string, any> | null> {
    if (!ctx.appRpc) {
        return null;
    }
    const sessionId = String(ctx.state.sessionId || '').trim();
    if (!sessionId) {
        return null;
    }
    const workspace = String(ctx.state.workspace || '').trim();
    const response = await ctx.appRpc.request('review.comments.save', {
        sessionId,
        workspace,
        comment: { ...comment, workspace }
    });
    return response?.comment || null;
}

export async function deleteReviewLineCommentFromSession(ctx: ReviewCommentHandlerContext, id: string): Promise<boolean> {
    if (!ctx.appRpc) {
        return false;
    }
    const sessionId = String(ctx.state.sessionId || '').trim();
    if (!sessionId || !String(id || '').trim()) {
        return false;
    }
    const response = await ctx.appRpc.request('review.comments.delete', {
        sessionId,
        id: String(id).trim()
    });
    return !!response?.removed;
}
