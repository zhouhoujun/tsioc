import type { AppRpcRequestContext } from '../contracts/AppRpc';
import type { ReviewRun } from '@tsdi/agent';
import { AppRpcError } from '../contracts/AppRpc';
import { requireSessionId, requireString } from './request-helpers';

interface ReviewRpcHost {
    tools: { invoke(name: string, input: any, sessionId: string, principalId?: string, workdir?: string): Promise<any> };
    reviewFindings?: any;
    uuid: { generate(): string };
    ensureSessionAccess(sessionId: string, context: any): Promise<void>;
    resolveWorkspace(): string | undefined;
}

export async function reviewDiff(host: ReviewRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const base = typeof params?.base === 'string' && params.base.trim() ? params.base.trim() : 'HEAD';
    const input: Record<string, any> = { base };
    if (typeof params?.scope === 'string' && params.scope.trim()) input.scope = params.scope.trim();
    const range = typeof params?.range === 'string' && params.range.trim() ? params.range.trim() : undefined;
    if (range) input.range = range;
    if (Array.isArray(params?.paths)) {
        const paths = params.paths.map((path: unknown) => String(path).trim()).filter((path: string) => !!path);
        if (paths.length) input.paths = paths;
    }
    if (typeof params?.includeStats === 'boolean') input.includeStats = params.includeStats;
    if (typeof params?.maxDiffChars === 'number' && Number.isFinite(params.maxDiffChars)) input.maxDiffChars = params.maxDiffChars;
    input.workdir = resolveReviewWorkdir(host, params, sessionId);
    return { sessionId, review: await host.tools.invoke('review_diff', input, sessionId, context.principalId, input.workdir) };
}

export async function listReviewRuns(host: ReviewRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim() ? params.sessionId.trim() : undefined;
    if (sessionId) await host.ensureSessionAccess(sessionId, context);
    const commit = typeof params?.commit === 'string' && params.commit.trim() ? params.commit.trim() : undefined;
    const runs = await host.reviewFindings?.list(sessionId, commit) ?? [];
    return { sessionId: sessionId ?? null, runs: runs.map(toReviewRunView) };
}

export async function getReviewRun(host: ReviewRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const id = requireString(params?.id, 'review.get id');
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim() ? params.sessionId.trim() : undefined;
    if (sessionId) await host.ensureSessionAccess(sessionId, context);
    const run = await host.reviewFindings?.get(id) ?? null;
    if (!run) throw new AppRpcError(-32004, `Review run '${id}' not found`);
    if (!sessionId) await host.ensureSessionAccess(run.sessionId, context);
    return { run: toReviewRunView(run) };
}

export async function saveReviewRun(host: ReviewRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    if (!host.reviewFindings) throw new AppRpcError(-32603, 'ReviewFindingsStore is not available');
    const run = params?.run;
    if (!run || typeof run !== 'object') throw new AppRpcError(-32602, 'Invalid params: run is required');
    const id = typeof run.id === 'string' && run.id.trim() ? run.id.trim() : `review-${host.uuid.generate()}`;
    const base = typeof run.base === 'string' && run.base.trim() ? run.base.trim() : 'HEAD';
    const files = Array.isArray(run.files) ? run.files.map((file: unknown) => String(file).trim()).filter((file: string) => !!file) : [];
    const findings = Array.isArray(run.findings) ? run.findings : [];
    const saved = await host.reviewFindings.save({
        id,
        sessionId,
        base,
        range: typeof run.range === 'string' && run.range.trim() ? run.range.trim() : undefined,
        paths: Array.isArray(run.paths) ? run.paths.map((path: unknown) => String(path).trim()).filter((path: string) => !!path) : undefined,
        commitSha: typeof run.commitSha === 'string' && run.commitSha.trim() ? run.commitSha.trim() : undefined,
        files,
        diffSummary: typeof run.diffSummary === 'string' ? run.diffSummary : undefined,
        createdAt: typeof run.createdAt === 'number' && Number.isFinite(run.createdAt) ? run.createdAt : Date.now(),
        findings
    });
    return { sessionId, run: toReviewRunView(saved) };
}

function resolveReviewWorkdir(host: ReviewRpcHost, params: any, sessionId: string): string {
    const requested = typeof params?.workdir === 'string' && params.workdir.trim() ? params.workdir.trim() : '';
    if (requested) return requested;
    const workspace = host.resolveWorkspace();
    return workspace || process.cwd();
}

function toReviewRunView(run: ReviewRun): Record<string, any> {
    return {
        id: run.id,
        sessionId: run.sessionId,
        base: run.base,
        range: run.range ?? null,
        paths: run.paths ?? null,
        commitSha: run.commitSha ?? null,
        files: run.files,
        diffSummary: run.diffSummary ?? null,
        createdAt: run.createdAt,
        findings: run.findings
    };
}
