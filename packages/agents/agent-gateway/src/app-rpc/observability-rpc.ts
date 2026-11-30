import {
    buildCompactionHistoryTrend,
    buildSummaryQualityTrend,
    CommandExchangeRecord,
    CommandExchangeStaleError,
    ExchangeMetricsSnapshot,
    parseCommandExchangeRecord,
    redactCommandExchangeRecord,
    TurnDiagnosticsTrendPoint
} from '@tsdi/agent';
import { AppRpcError } from '../contracts/AppRpc';
import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { summarizeUsageForSessions } from '../usage/UsageStats';
import { requireSessionId } from './request-helpers';

interface ObservabilityRpcHost {
    events: { getHistory(sessionId: string): Promise<any> };
    timeline?: any;
    commandExchange?: any;
    exchangeMetrics?: { record(kind: string): void; snapshot(): ExchangeMetricsSnapshot } | null;
    audit?: any;
    summaryQuality?: any;
    compactionHistory?: any;
    turnDiagnostics?: any;
    sessions: {
        listSessionIds(): Promise<string[]>;
        get(sessionId: string): Promise<any>;
    };
    runtime: { getTokenBudgetState(sessionId: string): Promise<any> };
    owners: { listOwned(ids: string[], principalId?: string): Promise<string[]> };
    ensureSessionAccess(sessionId: string, context: any, options?: { createIfMissing?: boolean }): Promise<void>;
}

export async function getEventHistory(host: ObservabilityRpcHost, sessionId: string, context: AppRpcRequestContext): Promise<any> {
    await host.ensureSessionAccess(sessionId, context);
    return host.events.getHistory(sessionId);
}

export async function queryTimeline(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    if (!host.timeline) {
        return { sessionId, entries: [], hasMore: false };
    }
    const cursor = typeof params?.cursor === 'string' && params.cursor.trim() ? params.cursor.trim() : undefined;
    const limit = typeof params?.limit === 'number' ? params.limit : undefined;
    const page = await host.timeline.query(sessionId, { cursor, limit });
    return {
        sessionId,
        entries: page.entries,
        ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
        hasMore: page.hasMore
    };
}

export async function replayTimeline(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    if (!host.timeline) {
        return { sessionId, events: [] };
    }
    const sinceSeqRaw = Number(params?.sinceSeq);
    const sinceSeq = Number.isFinite(sinceSeqRaw) ? sinceSeqRaw : undefined;
    const events = await host.timeline.replay(sessionId, sinceSeq);
    return { sessionId, sinceSeq: sinceSeq ?? -1, events };
}

export async function queryCommandExchange(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await ensureExchangeSessionAccess(host, sessionId, context);
    if (!host.commandExchange) {
        return { sessionId, records: [], hasMore: false };
    }
    const cursor = typeof params?.cursor === 'string' && params.cursor.trim() ? params.cursor.trim() : undefined;
    const sinceSeqRaw = Number(params?.sinceSeq);
    const sinceSeq = Number.isFinite(sinceSeqRaw) ? sinceSeqRaw : undefined;
    const limit = typeof params?.limit === 'number' ? params.limit : undefined;
    const page = await host.commandExchange.query(sessionId, { cursor, sinceSeq, limit });
    return {
        sessionId,
        records: page.records,
        ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
        hasMore: page.hasMore
    };
}

export async function replayCommandExchange(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await ensureExchangeSessionAccess(host, sessionId, context);
    if (!host.commandExchange) {
        return { sessionId, records: [] };
    }
    const sinceSeqRaw = Number(params?.sinceSeq);
    const sinceSeq = Number.isFinite(sinceSeqRaw) ? sinceSeqRaw : undefined;
    const records = await host.commandExchange.replay(sessionId, sinceSeq);
    return { sessionId, sinceSeq: sinceSeq ?? -1, records };
}

export async function appendCommandExchange(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await ensureExchangeSessionAccess(host, sessionId, context, { createIfMissing: true });
    if (!host.commandExchange) {
        throw new AppRpcError(-32603, 'command_exchange.append: command exchange store not configured');
    }
    const source = params?.record;
    if (!source || typeof source !== 'object') {
        host.exchangeMetrics?.record('dropped');
        throw new AppRpcError(-32602, 'command_exchange.append: record is required');
    }
    const record: Omit<CommandExchangeRecord, 'seq'> = parseCommandExchangeRecord(sessionId, source);
    let saved: CommandExchangeRecord;
    try {
        saved = await host.commandExchange.append(record);
    } catch (error) {
        if (error instanceof CommandExchangeStaleError) {
            throw new AppRpcError(-32005, error.message, { sessionId: error.sessionId, sessionEpoch: error.sessionEpoch, maxEpoch: error.maxEpoch });
        }
        throw error;
    }
    return { sessionId, record: redactCommandExchangeRecord(saved) };
}

export async function getExchangeMetrics(host: ObservabilityRpcHost): Promise<ExchangeMetricsSnapshot> {
    return host.exchangeMetrics?.snapshot() ?? { dropped: 0, stale: 0, duplicate: 0, unauthorized: 0 };
}

/** Ensure session access, counting a forbidden principal as an unauthorized exchange. */
export async function ensureExchangeSessionAccess(
    host: ObservabilityRpcHost,
    sessionId: string,
    context: AppRpcRequestContext,
    options?: { createIfMissing?: boolean }
): Promise<void> {
    try {
        await host.ensureSessionAccess(sessionId, context, options);
    } catch (error) {
        if (error instanceof AppRpcError && error.code === -32003) {
            host.exchangeMetrics?.record('unauthorized');
        }
        throw error;
    }
}

export async function listAudit(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const toolName = typeof params?.toolName === 'string' && params.toolName.trim() ? params.toolName.trim() : undefined;
    const status = typeof params?.status === 'string' && params.status.trim() ? params.status.trim() : undefined;
    const records = await host.audit?.list(sessionId) ?? [];
    return {
        sessionId,
        records: records.filter((record: any) => {
            if (toolName && record.toolName !== toolName) {
                return false;
            }
            if (status && record.status !== status) {
                return false;
            }
            return true;
        }).map((record: any) => ({
            id: record.id,
            sessionId: record.sessionId,
            toolName: record.toolName,
            toolCallId: record.toolCallId,
            status: record.status,
            inputSummary: record.inputSummary ?? null,
            outputSummary: record.outputSummary ?? null,
            error: record.error ?? null,
            durationMs: record.durationMs ?? null,
            attemptCount: record.attemptCount ?? null,
            principalId: record.principalId ?? null,
            createdAt: record.createdAt,
            metadata: record.metadata ?? null
        }))
    };
}

export async function listSummaryQuality(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.summaryQuality) {
        return { records: [] };
    }
    const provider = typeof params?.provider === 'string' && params.provider.trim() ? params.provider.trim() : undefined;
    const model = typeof params?.model === 'string' && params.model.trim() ? params.model.trim() : undefined;
    const limitRaw = Number(params?.limit);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(0, Math.floor(limitRaw)), 200) : 200;
    const records = await host.summaryQuality.list({ provider, model, limit });
    return {
        records: records.map((record: any) => ({
            id: record.id,
            provider: record.provider,
            model: record.model ?? null,
            total: record.total,
            fieldCompleteness: record.fieldCompleteness,
            annotationQuality: record.annotationQuality,
            lengthBalance: record.lengthBalance,
            truncationScore: record.truncationScore,
            fallbackUsed: record.fallbackUsed,
            summaryLength: record.summaryLength,
            evidenceCoverage: record.evidenceCoverage ?? null,
            createdAt: record.createdAt
        }))
    };
}

export async function getSummaryQualityStats(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.summaryQuality) {
        return { aggregates: [] };
    }
    const provider = typeof params?.provider === 'string' && params.provider.trim() ? params.provider.trim() : undefined;
    const model = typeof params?.model === 'string' && params.model.trim() ? params.model.trim() : undefined;
    const aggregates = await host.summaryQuality.aggregate(provider, model);
    return { aggregates };
}

export async function getSummaryQualityTrend(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.summaryQuality) {
        return { trend: [] };
    }
    const provider = typeof params?.provider === 'string' && params.provider.trim() ? params.provider.trim() : undefined;
    const model = typeof params?.model === 'string' && params.model.trim() ? params.model.trim() : undefined;
    const limitRaw = Number(params?.limit);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(0, Math.floor(limitRaw)), 500) : 500;
    const bucketSizeRaw = Number(params?.bucketSize);
    const bucketSize = Number.isFinite(bucketSizeRaw) && bucketSizeRaw > 0 ? bucketSizeRaw : undefined;
    const maxBucketsRaw = Number(params?.maxBuckets);
    const maxBuckets = Number.isFinite(maxBucketsRaw) ? Math.min(Math.max(1, Math.floor(maxBucketsRaw)), 90) : undefined;
    const records = await host.summaryQuality.list({ provider, model, limit });
    const trend = buildSummaryQualityTrend(records, { provider, model, bucketSize, maxBuckets });
    return {
        trend: trend.map(point => ({
            provider: point.provider,
            bucketStart: point.bucketStart,
            recordCount: point.recordCount,
            avgTotal: point.avgTotal,
            minTotal: point.minTotal,
            maxTotal: point.maxTotal,
            avgFieldCompleteness: point.avgFieldCompleteness,
            avgAnnotationQuality: point.avgAnnotationQuality,
            avgLengthBalance: point.avgLengthBalance,
            avgTruncationScore: point.avgTruncationScore,
            fallbackRate: point.fallbackRate,
            avgEvidenceCoverage: point.avgEvidenceCoverage
        }))
    };
}

export async function getUsageStats(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const range = resolveUsageRange(params?.range);
    const since = resolveUsageSince(params?.since);
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim() ? params.sessionId.trim() : undefined;
    let sessionIds: string[];
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context);
        sessionIds = [sessionId];
    } else {
        const allSessionIds = await host.sessions.listSessionIds();
        sessionIds = context.principalId
            ? await host.owners.listOwned(allSessionIds, context.principalId)
            : allSessionIds;
    }
    const budgets: Record<string, any> = {};
    for (const scopedId of sessionIds) {
        try {
            budgets[scopedId] = await host.runtime.getTokenBudgetState(scopedId);
        } catch {
            budgets[scopedId] = [];
        }
    }
    const usage = await summarizeUsageForSessions(host.sessions as any, sessionIds, host.turnDiagnostics, { since });
    return {
        usage,
        ...(range ? { range, selected: usage[range] } : {}),
        ...(since ? { since } : {}),
        budgets
    };
}

function resolveUsageRange(value: unknown): 'daily' | 'weekly' | 'cumulative' | undefined {
    if (value == null || value === '') return undefined;
    if (value === 'daily' || value === 'weekly' || value === 'cumulative') return value;
    throw new AppRpcError(-32602, "usage.stats range must be 'daily', 'weekly', or 'cumulative'.");
}

function resolveUsageSince(value: unknown): number | undefined {
    if (value == null || value === '') return undefined;
    const parsed = typeof value === 'number' ? value : /^\d+$/.test(String(value)) ? Number(value) : Date.parse(String(value));
    if (!Number.isFinite(parsed) || parsed < 0) throw new AppRpcError(-32602, 'usage.stats since must be an epoch millisecond value or ISO date.');
    return parsed;
}

export async function listCompactionHistory(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.compactionHistory) {
        return { records: [] };
    }
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const levelRaw = typeof params?.level === 'string' && params.level.trim() ? params.level.trim() : undefined;
    const limitRaw = Number(params?.limit);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(0, Math.floor(limitRaw)), 200) : 200;
    const records = await host.compactionHistory.list(sessionId, { limit });
    return {
        records: records
            .filter((record: any) => !levelRaw || record.level === levelRaw)
            .map((record: any) => ({
                id: record.id,
                sessionId: record.sessionId,
                strategy: record.strategy,
                compactionTriggered: record.compactionTriggered,
                level: record.level,
                summaryInserted: record.summaryInserted,
                beforeMessageCount: record.beforeMessageCount,
                afterMessageCount: record.afterMessageCount,
                beforeTokens: record.beforeTokens,
                afterTokens: record.afterTokens,
                compactedMessageCount: record.compactedMessageCount,
                preservedAnchorCount: record.preservedAnchorCount,
                recentMessageCount: record.recentMessageCount,
                prunedMessageCount: record.prunedMessageCount,
                toolMessagesCompacted: record.toolMessagesCompacted,
                compressionRatio: record.compressionRatio,
                cumulativeTokenSavings: record.cumulativeTokenSavings,
                replayed: record.replayed,
                replayKind: record.replayKind ?? null,
                createdAt: record.createdAt,
                metadata: record.metadata ?? null
            }))
    };
}

export async function getCompactionHistoryStats(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.compactionHistory) {
        return { aggregates: [] };
    }
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim() ? params.sessionId.trim() : undefined;
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context);
    }
    const aggregates = await host.compactionHistory.aggregate(sessionId);
    return {
        aggregates: aggregates.map((aggregate: any) => ({
            sessionId: aggregate.sessionId,
            recordCount: aggregate.recordCount,
            compactedCount: aggregate.compactedCount,
            prunedCount: aggregate.prunedCount,
            avgCompressionRatio: aggregate.avgCompressionRatio,
            totalTokensBefore: aggregate.totalTokensBefore,
            totalTokensAfter: aggregate.totalTokensAfter,
            totalTokensSaved: aggregate.totalTokensSaved,
            timeRange: aggregate.timeRange ?? null
        }))
    };
}

export async function getCompactionHistoryTrend(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.compactionHistory) {
        return { trend: [] };
    }
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim() ? params.sessionId.trim() : undefined;
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context);
    }
    const bucketSizeRaw = Number(params?.bucketSize);
    const bucketSize = Number.isFinite(bucketSizeRaw) && bucketSizeRaw > 0 ? bucketSizeRaw : undefined;
    const maxBucketsRaw = Number(params?.maxBuckets);
    const maxBuckets = Number.isFinite(maxBucketsRaw) ? Math.min(Math.max(1, Math.floor(maxBucketsRaw)), 90) : undefined;
    const trend = await host.compactionHistory.trend(sessionId, { bucketSize, maxBuckets });
    return {
        trend: trend.map((point: any) => ({
            sessionId: point.sessionId,
            bucketStart: point.bucketStart,
            recordCount: point.recordCount,
            compactedCount: point.compactedCount,
            prunedCount: point.prunedCount,
            avgCompressionRatio: point.avgCompressionRatio,
            totalTokensBefore: point.totalTokensBefore,
            totalTokensAfter: point.totalTokensAfter,
            totalTokensSaved: point.totalTokensSaved
        }))
    };
}

export async function listTurnDiagnostics(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.turnDiagnostics) {
        return { records: [] };
    }
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const limitRaw = Number(params?.limit);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(0, Math.floor(limitRaw)), 200) : 200;
    const records = await host.turnDiagnostics.list(sessionId, { limit });
    return {
        records: records.map((record: any) => ({
            id: record.id,
            sessionId: record.sessionId,
            createdAt: record.createdAt,
            emptyResponseRetryCount: record.emptyResponseRetryCount,
            followUpRecoveryCount: record.followUpRecoveryCount,
            followUpContextRewritten: record.followUpContextRewritten,
            finalAssistantWasClarification: record.finalAssistantWasClarification,
            repeatedClarificationDetected: record.repeatedClarificationDetected,
            compactionCount: record.compactionCount,
            totalTokenSavings: record.totalTokenSavings,
            compressionRatio: record.compressionRatio ?? null,
            compactionLevel: record.compactionLevel ?? null,
            promptCache: record.promptCache ?? null
        }))
    };
}

export async function getTurnDiagnosticsStats(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.turnDiagnostics) {
        return { aggregate: null };
    }
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim() ? params.sessionId.trim() : undefined;
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context);
        return { aggregate: await host.turnDiagnostics.aggregate([sessionId]) };
    }
    const all = await host.turnDiagnostics.list();
    const sessionIds: string[] = [...new Set<string>(all.map((record: any) => String(record.sessionId)))];
    const owned = await host.owners.listOwned(sessionIds, context.principalId);
    return { aggregate: await host.turnDiagnostics.aggregate(owned) };
}

export async function getTurnDiagnosticsTrend(host: ObservabilityRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.turnDiagnostics) {
        return { trend: [] };
    }
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim() ? params.sessionId.trim() : undefined;
    const bucketSizeRaw = Number(params?.bucketSize);
    const bucketSize = Number.isFinite(bucketSizeRaw) && bucketSizeRaw > 0 ? bucketSizeRaw : undefined;
    const maxBucketsRaw = Number(params?.maxBuckets);
    const maxBuckets = Number.isFinite(maxBucketsRaw) && maxBucketsRaw > 0 ? Math.min(Math.floor(maxBucketsRaw), 90) : undefined;
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context);
        const trend = await host.turnDiagnostics.trend([sessionId], { bucketSize, maxBuckets });
        return { trend: trend.map((point: TurnDiagnosticsTrendPoint) => toTurnDiagnosticsTrendView(point)) };
    }
    const all = await host.turnDiagnostics.list();
    const sessionIds: string[] = [...new Set<string>(all.map((record: any) => String(record.sessionId)))];
    const owned = await host.owners.listOwned(sessionIds, context.principalId);
    const trend = await host.turnDiagnostics.trend(owned, { bucketSize, maxBuckets });
    return { trend: trend.map((point: TurnDiagnosticsTrendPoint) => toTurnDiagnosticsTrendView(point)) };
}

export function toTurnDiagnosticsTrendView(point: TurnDiagnosticsTrendPoint): Record<string, any> {
    return {
        sessionId: point.sessionId,
        bucketStart: point.bucketStart,
        recordCount: point.recordCount,
        emptyResponseCount: point.emptyResponseCount,
        repeatedClarificationCount: point.repeatedClarificationCount,
        followUpRecoveryCount: point.followUpRecoveryCount,
        compactionCount: point.compactionCount,
        totalTokenSavings: point.totalTokenSavings,
        avgCompressionRatio: point.avgCompressionRatio
    };
}
