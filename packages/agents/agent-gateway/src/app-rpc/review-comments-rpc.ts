import { AppRpcError } from '../contracts/AppRpc';
import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { requireSessionId, requireString } from './request-helpers';

export const REVIEW_COMMENTS_KEY = 'review.comments';
const MAX_COMMENT_BODY = 4000;
const MAX_COMMENT_PATH = 1024;
const MAX_COMMENT_RANGE = 500;
const MAX_LINE_NUMBER = 1_000_000;

export interface ReviewLineCommentRecord {
    id: string;
    sessionId: string;
    workspace: string;
    path: string;
    startLine: number;
    endLine: number;
    side: 'old' | 'new' | 'both';
    body: string;
    createdAt: string;
    updatedAt: string;
}

interface ReviewCommentsHost {
    runtime: {
        putMemory(sessionId: string, key: string, value: string, scope: 'session' | 'global'): Promise<any>;
    };
    memory: { getAll(sessionId: string): Promise<Array<{ key: string; value: string }>> };
    ensureSessionAccess(sessionId: string, context: any, options?: { createIfMissing?: boolean }): Promise<void>;
    uuid: { generate(): string };
}

export async function listReviewComments(host: ReviewCommentsHost, params: any, context: AppRpcRequestContext): Promise<{ comments: ReviewLineCommentRecord[] }> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const workspace = normalizeWorkspace(params?.workspace);
    const comments = await readComments(host, sessionId);
    return {
        comments: workspace
            ? comments.filter(comment => !comment.workspace || comment.workspace === workspace)
            : comments
    };
}

export async function saveReviewComment(host: ReviewCommentsHost, params: any, context: AppRpcRequestContext): Promise<{ ok: boolean; comment: ReviewLineCommentRecord }> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const input = params?.comment;
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new AppRpcError(-32602, 'Invalid params: comment is required');
    }
    const path = requireString(input.path, 'comment.path');
    if (path.length > MAX_COMMENT_PATH) {
        throw new AppRpcError(-32602, `Invalid params: comment.path must be at most ${MAX_COMMENT_PATH} characters`);
    }
    const body = requireString(input.body, 'comment.body');
    if (body.length > MAX_COMMENT_BODY) {
        throw new AppRpcError(-32602, `Invalid params: comment.body must be at most ${MAX_COMMENT_BODY} characters`);
    }
    const startLine = requireLineNumber(input.startLine, 'comment.startLine');
    const endLine = requireLineNumber(input.endLine ?? input.startLine, 'comment.endLine');
    if (endLine < startLine) {
        throw new AppRpcError(-32602, 'Invalid params: comment.endLine must be greater than or equal to comment.startLine');
    }
    if (endLine - startLine > MAX_COMMENT_RANGE) {
        throw new AppRpcError(-32602, `Invalid params: comment range must span at most ${MAX_COMMENT_RANGE} lines`);
    }
    const side = normalizeSide(input.side);
    const workspace = normalizeWorkspace(input.workspace ?? params?.workspace);
    const comments = await readComments(host, sessionId);
    const now = new Date().toISOString();
    const commentId = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : '';
    let next: ReviewLineCommentRecord;
    if (commentId) {
        const existing = comments.find(comment => comment.id === commentId);
        if (!existing) {
            throw new AppRpcError(-32004, `Review comment '${commentId}' not found`);
        }
        next = {
            ...existing,
            path,
            startLine,
            endLine,
            side,
            body,
            workspace: workspace || existing.workspace,
            updatedAt: now
        };
    } else {
        next = {
            id: `rc-${host.uuid.generate()}`,
            sessionId,
            workspace,
            path,
            startLine,
            endLine,
            side,
            body,
            createdAt: now,
            updatedAt: now
        };
    }
    const nextComments = commentId
        ? comments.map(comment => comment.id === commentId ? next : comment)
        : [...comments, next];
    await writeComments(host, sessionId, nextComments);
    return { ok: true, comment: next };
}

export async function deleteReviewComment(host: ReviewCommentsHost, params: any, context: AppRpcRequestContext): Promise<{ ok: boolean; removed: boolean }> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const id = requireString(params?.id, 'id');
    const comments = await readComments(host, sessionId);
    const nextComments = comments.filter(comment => comment.id !== id);
    if (nextComments.length === comments.length) {
        return { ok: true, removed: false };
    }
    await writeComments(host, sessionId, nextComments);
    return { ok: true, removed: true };
}

async function readComments(host: ReviewCommentsHost, sessionId: string): Promise<ReviewLineCommentRecord[]> {
    const records = await host.memory.getAll(sessionId);
    const record = (records || []).find(item => item.key === REVIEW_COMMENTS_KEY);
    if (!record?.value) {
        return [];
    }
    try {
        const parsed = JSON.parse(record.value);
        const comments = Array.isArray(parsed) ? parsed : parsed?.comments;
        if (!Array.isArray(comments)) {
            return [];
        }
        return comments.filter(isCommentRecord);
    } catch {
        return [];
    }
}

async function writeComments(host: ReviewCommentsHost, sessionId: string, comments: ReviewLineCommentRecord[]): Promise<void> {
    await host.runtime.putMemory(sessionId, REVIEW_COMMENTS_KEY, JSON.stringify({ version: 1, comments }), 'session');
}

function isCommentRecord(value: any): value is ReviewLineCommentRecord {
    return !!value
        && typeof value === 'object'
        && typeof value.id === 'string'
        && typeof value.path === 'string'
        && typeof value.body === 'string'
        && Number.isInteger(value.startLine)
        && Number.isInteger(value.endLine);
}

function requireLineNumber(value: unknown, field: string): number {
    const line = typeof value === 'number' ? value : Number.NaN;
    if (!Number.isInteger(line) || line < 1 || line > MAX_LINE_NUMBER) {
        throw new AppRpcError(-32602, `Invalid params: ${field} must be a positive integer`);
    }
    return line;
}

function normalizeSide(value: unknown): 'old' | 'new' | 'both' {
    return value === 'old' || value === 'both' ? value : 'new';
}

function normalizeWorkspace(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}
