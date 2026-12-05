import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    deleteReviewLineCommentFromSession,
    loadReviewLineCommentsForScope,
    saveReviewLineCommentToSession
} from '../src/AgentConsoleReviewCommentHandlers';

function createContext() {
    const calls: Array<{ method: string; payload: any }> = [];
    const ctx: any = {
        state: { sessionId: 's1', workspace: '/work/app', reviewLineComments: [] as any[] },
        appRpc: {
            async request(method: string, payload: any) {
                calls.push({ method, payload });
                if (method === 'review.comments.list') {
                    return { comments: [{ id: 'c1', path: 'a.ts', startLine: 1, endLine: 1, side: 'new', body: 'note' }] };
                }
                if (method === 'review.comments.save') {
                    return { ok: true, comment: { ...payload.comment, id: payload.comment.id || 'c2' } };
                }
                if (method === 'review.comments.delete') {
                    return { ok: true, removed: payload.id === 'c1' };
                }
                return {};
            }
        }
    };
    return { ctx, calls };
}

@Suite('review comment handlers')
export class ReviewCommentHandlersTest {
    @Test('loads comments for the active session workspace')
    async loads() {
        const { ctx, calls } = createContext();
        await loadReviewLineCommentsForScope(ctx);
        expect(calls[0]).toEqual({
            method: 'review.comments.list',
            payload: { sessionId: 's1', workspace: '/work/app' }
        });
        expect(ctx.state.reviewLineComments.length).toEqual(1);
    }

    @Test('saves and deletes through the session RPC')
    async savesAndDeletes() {
        const { ctx, calls } = createContext();
        const saved = await saveReviewLineCommentToSession(ctx, {
            path: 'a.ts', startLine: 2, endLine: 2, side: 'new', body: 'note'
        });
        expect(saved?.workspace).toEqual('/work/app');
        expect(calls[0].method).toEqual('review.comments.save');
        expect(calls[0].payload.comment.body).toEqual('note');

        expect(await deleteReviewLineCommentFromSession(ctx, 'c1')).toEqual(true);
        expect(await deleteReviewLineCommentFromSession(ctx, 'missing')).toEqual(false);
    }

    @Test('is a no-op without an RPC bridge')
    async noBridge() {
        const ctx: any = { state: { sessionId: 's1', workspace: '', reviewLineComments: [] }, appRpc: null };
        await loadReviewLineCommentsForScope(ctx);
        expect(await saveReviewLineCommentToSession(ctx, { path: 'a.ts', startLine: 1, body: 'x' })).toEqual(null);
        expect(await deleteReviewLineCommentFromSession(ctx, 'c1')).toEqual(false);
    }
}
