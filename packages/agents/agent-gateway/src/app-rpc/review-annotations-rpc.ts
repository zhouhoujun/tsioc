import { AppRpcError } from '../contracts/AppRpc';
import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { requireSessionId, requireString } from './request-helpers';

export const REVIEW_ANNOTATIONS_CACHE_KEY = 'agent-ui.review.annotations-cache';

interface ReviewAnnotationsHost {
    runtime: {
        putMemory(sessionId: string, key: string, value: string, scope: 'session' | 'global'): Promise<any>;
        setReviewGate(sessionId: string, taskId: string): void;
        clearReviewGate(sessionId: string): void;
        getReviewGateStatus(sessionId: string): { active: boolean; taskId?: string };
    };
    memory: { getAll(sessionId: string): Promise<Array<{ key: string; value: string }>> };
    ensureSessionAccess(sessionId: string, context: any, options?: { createIfMissing?: boolean }): Promise<void>;
}

export async function saveReviewAnnotations(host: ReviewAnnotationsHost, params: any, context: AppRpcRequestContext): Promise<{ ok: boolean }> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const cache = params?.cache;
    if (cache === undefined || cache === null) {
        throw new AppRpcError(-32602, 'Invalid params: cache is required');
    }
    const cacheKey = resolveCacheKey(params) || sessionId;
    await host.runtime.putMemory(sessionId, memoryKey(cacheKey), JSON.stringify(cache), 'session');
    return { ok: true };
}

export async function loadReviewAnnotations(host: ReviewAnnotationsHost, params: any, context: AppRpcRequestContext): Promise<Record<string, Record<string, any>> | null> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const records = await host.memory.getAll(sessionId);
    const cacheKey = resolveCacheKey(params) || sessionId;
    const record = (records || []).find(item => item.key === memoryKey(cacheKey))
        || (records || []).find(item => item.key === REVIEW_ANNOTATIONS_CACHE_KEY);
    if (!record) {
        return null;
    }
    try {
        return JSON.parse(record.value) || null;
    } catch {
        return null;
    }
}

export async function setReviewGate(host: ReviewAnnotationsHost, params: any, context: AppRpcRequestContext): Promise<{ ok: boolean; taskId: string }> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const taskId = requireString(params?.taskId, 'taskId');
    host.runtime.setReviewGate(sessionId, taskId);
    return { ok: true, taskId };
}

export async function clearReviewGate(host: ReviewAnnotationsHost, params: any, context: AppRpcRequestContext): Promise<{ ok: boolean }> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    host.runtime.clearReviewGate(sessionId);
    return { ok: true };
}

export async function getReviewGateStatus(host: ReviewAnnotationsHost, params: any, context: AppRpcRequestContext): Promise<{ active: boolean; taskId?: string }> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return host.runtime.getReviewGateStatus(sessionId);
}

export async function writeReviewConclusions(host: ReviewAnnotationsHost, params: any, context: AppRpcRequestContext): Promise<{ ok: boolean; key: string }> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
    const conclusions = params?.conclusions;
    if (!conclusions || typeof conclusions !== 'object') {
        throw new AppRpcError(-32602, 'review.conclusions.write requires a conclusions object');
    }
    const key = 'review.conclusions';
    await host.runtime.putMemory(sessionId, key, JSON.stringify(conclusions), 'session');
    return { ok: true, key };
}

function resolveCacheKey(params: any): string | undefined {
    const cacheKey = typeof params?.cacheKey === 'string' && params.cacheKey.trim() ? params.cacheKey.trim() : '';
    if (cacheKey) return cacheKey;
    const reviewTaskId = typeof params?.reviewTaskId === 'string' && params.reviewTaskId.trim() ? params.reviewTaskId.trim() : '';
    if (!reviewTaskId) return undefined;
    const sourceSessionId = typeof params?.sourceSessionId === 'string' && params.sourceSessionId.trim() ? params.sourceSessionId.trim() : '';
    return sourceSessionId ? `${sourceSessionId}:${reviewTaskId}` : reviewTaskId;
}

function memoryKey(cacheKey: string): string {
    return `${REVIEW_ANNOTATIONS_CACHE_KEY}:${cacheKey}`;
}
