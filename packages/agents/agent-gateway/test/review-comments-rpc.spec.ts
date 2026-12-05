import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    deleteReviewComment,
    listReviewComments,
    saveReviewComment
} from '../src/app-rpc/review-comments-rpc';

function createHost() {
    const memory = new Map<string, Map<string, string>>();
    let counter = 0;
    const host = {
        runtime: {
            async putMemory(sessionId: string, key: string, value: string) {
                const records = memory.get(sessionId) || new Map<string, string>();
                records.set(key, value);
                memory.set(sessionId, records);
            }
        },
        memory: {
            async getAll(sessionId: string) {
                return Array.from(memory.get(sessionId)?.entries() || []).map(([key, value]) => ({ key, value }));
            }
        },
        async ensureSessionAccess(sessionId: string, context: any) {
            if (context?.denied) {
                throw new Error('denied');
            }
        },
        uuid: { generate: () => `id-${++counter}` }
    };
    return { host: host as any, memory };
}

const context = { principalId: 'local-system' } as any;

@Suite('review comments rpc')
export class ReviewCommentsRpcTest {
    @Test('saves a line comment scoped to session and workspace')
    async saveAndList() {
        const { host } = createHost();
        const saved = await saveReviewComment(host, {
            sessionId: 's1',
            workspace: '/work/app',
            comment: { path: 'src/a.ts', startLine: 12, endLine: 14, side: 'new', body: '  Please guard this.  ' }
        }, context);
        expect(saved.ok).toEqual(true);
        expect(saved.comment.id).toEqual('rc-id-1');
        expect(saved.comment.body).toEqual('Please guard this.');
        expect(saved.comment.workspace).toEqual('/work/app');
        expect(saved.comment.sessionId).toEqual('s1');

        const listed = await listReviewComments(host, { sessionId: 's1', workspace: '/work/app' }, context);
        expect(listed.comments.length).toEqual(1);
        const otherWorkspace = await listReviewComments(host, { sessionId: 's1', workspace: '/work/other' }, context);
        expect(otherWorkspace.comments).toEqual([]);
    }

    @Test('updates an existing comment by id and keeps createdAt')
    async update() {
        const { host } = createHost();
        const first = await saveReviewComment(host, {
            sessionId: 's1', workspace: '/work/app',
            comment: { path: 'src/a.ts', startLine: 3, endLine: 3, body: 'first' }
        }, context);
        const updated = await saveReviewComment(host, {
            sessionId: 's1', workspace: '/work/app',
            comment: { id: first.comment.id, path: 'src/a.ts', startLine: 4, endLine: 5, body: 'second' }
        }, context);
        expect(updated.comment.id).toEqual(first.comment.id);
        expect(updated.comment.createdAt).toEqual(first.comment.createdAt);
        expect(updated.comment.startLine).toEqual(4);
        expect(updated.comment.endLine).toEqual(5);
        expect(updated.comment.body).toEqual('second');
        const listed = await listReviewComments(host, { sessionId: 's1' }, context);
        expect(listed.comments.length).toEqual(1);
    }

    @Test('deletes a comment without failing on a missing id')
    async remove() {
        const { host } = createHost();
        const saved = await saveReviewComment(host, {
            sessionId: 's1',
            comment: { path: 'src/a.ts', startLine: 1, endLine: 1, body: 'note' }
        }, context);
        expect((await deleteReviewComment(host, { sessionId: 's1', id: saved.comment.id }, context)).removed).toEqual(true);
        expect((await deleteReviewComment(host, { sessionId: 's1', id: saved.comment.id }, context)).removed).toEqual(false);
        expect((await listReviewComments(host, { sessionId: 's1' }, context)).comments).toEqual([]);
    }

    @Test('rejects empty bodies, inverted ranges and over-long spans')
    async validation() {
        const { host } = createHost();
        let error: any;
        try {
            await saveReviewComment(host, { sessionId: 's1', comment: { path: 'a.ts', startLine: 1, body: '   ' } }, context);
        } catch (err) {
            error = err;
        }
        expect(error?.code).toEqual(-32602);

        error = undefined;
        try {
            await saveReviewComment(host, { sessionId: 's1', comment: { path: 'a.ts', startLine: 5, endLine: 4, body: 'x' } }, context);
        } catch (err) {
            error = err;
        }
        expect(error?.code).toEqual(-32602);

        error = undefined;
        try {
            await saveReviewComment(host, { sessionId: 's1', comment: { path: 'a.ts', startLine: 1, endLine: 900, body: 'x' } }, context);
        } catch (err) {
            error = err;
        }
        expect(error?.code).toEqual(-32602);
    }

    @Test('rejects updating an unknown comment')
    async missingUpdate() {
        const { host } = createHost();
        let error: any;
        try {
            await saveReviewComment(host, { sessionId: 's1', comment: { id: 'nope', path: 'a.ts', startLine: 1, body: 'x' } }, context);
        } catch (err) {
            error = err;
        }
        expect(error?.code).toEqual(-32004);
    }
}
