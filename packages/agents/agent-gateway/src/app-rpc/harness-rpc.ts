import {
    buildAgentsRuleDraft,
    diffHarnessProfiles,
    getBuiltinHarnessProfiles,
    HarnessProfile,
    resolveHarnessProfile,
    snapshotHarnessProfile
} from '@tsdi/agent';
import { AppRpcError } from '../contracts/AppRpc';
import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { requireSessionId } from './request-helpers';

interface HarnessRpcHost {
    options: any;
    weaknessMiner?: any;
    turnDiagnostics?: any;
    owners: { listOwned(ids: string[], principalId?: string): Promise<string[]> };
    tools: { invoke(name: string, input: any, sessionId: string, principalId?: string): Promise<any> };
    ensureSessionAccess(sessionId: string, context: any): Promise<void>;
}

function parseTopN(raw: any): number | undefined {
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), 50) : undefined;
}

function parseThreshold(raw: any): number | undefined {
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : undefined;
}

function parseMinFailures(raw: any): number | undefined {
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined;
}

export async function runHarnessAudit(host: HarnessRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.weaknessMiner) {
        return { report: null };
    }
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim() ? params.sessionId.trim() : undefined;
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context);
        const report = await host.weaknessMiner.mine({
            sessionIds: [sessionId],
            topN: parseTopN(params?.topN),
            failureRateThreshold: parseThreshold(params?.failureRateThreshold),
            minFailures: parseMinFailures(params?.minFailures)
        });
        return { report, ...(params?.includeDraft ? { agentsRuleDraft: buildAgentsRuleDraft(report) } : {}) };
    }
    const all = await host.turnDiagnostics?.list() ?? [];
    const sessionIds: string[] = [...new Set<string>(all.map((record: any) => String(record.sessionId)))];
    const owned = await host.owners.listOwned(sessionIds, context.principalId);
    const since = Number.isFinite(Number(params?.since)) ? Number(params.since) : undefined;
    const report = await host.weaknessMiner.mine({
        sessionIds: owned.length > 0 ? owned : undefined,
        since,
        topN: parseTopN(params?.topN),
        failureRateThreshold: parseThreshold(params?.failureRateThreshold),
        minFailures: parseMinFailures(params?.minFailures)
    });
    return { report, ...(params?.includeDraft ? { agentsRuleDraft: buildAgentsRuleDraft(report) } : {}) };
}

export async function listRejectedActions(host: HarnessRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    if (!host.turnDiagnostics) {
        return { actions: [] };
    }
    const records = await host.turnDiagnostics.list(sessionId, { limit: 50 });
    const actions = records
        .flatMap((record: any) => (record.evidence?.entries ?? [])
            .filter((entry: any) => entry.falsified === true)
            .map((entry: any) => ({
                evidenceId: entry.id,
                turnId: record.id,
                toolName: entry.toolName,
                inputSummary: entry.inputSummary ?? '',
                falsificationReason: entry.falsificationReason ?? '',
                createdAt: entry.createdAt ?? record.createdAt
            })))
        .sort((left: any, right: any) => right.createdAt - left.createdAt)
        .slice(0, 10);
    return { actions };
}

export async function retryRejectedAction(host: HarnessRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const evidenceId = String(params?.evidenceId || '').trim();
    const toolName = String(params?.toolName || '').trim();
    if (!toolName) {
        throw new AppRpcError(-32602, 'toolName required');
    }
    if (!host.turnDiagnostics) {
        throw new AppRpcError(-32603, 'Turn diagnostics are not available in this gateway.');
    }
    let input: any = {};
    if (evidenceId) {
        const records = await host.turnDiagnostics.list(sessionId, { limit: 50 });
        for (const record of records) {
            const entry = (record.evidence?.entries ?? []).find((item: any) => item.id === evidenceId && item.toolName === toolName);
            if (entry) {
                const summary = String(entry.inputSummary ?? '').trim();
                try {
                    const parsed = summary ? JSON.parse(summary) : undefined;
                    if (parsed && typeof parsed === 'object') {
                        input = parsed;
                    }
                } catch {
                    input = { input: summary };
                }
                break;
            }
        }
    }
    const result = await host.tools.invoke(toolName, input, sessionId, context.principalId);
    return { retried: true, toolName, evidenceId: evidenceId || null, result };
}

export async function listHarnessProfiles(host: HarnessRpcHost): Promise<any> {
    const registry = getBuiltinHarnessProfiles();
    return {
        profiles: Object.values(registry).map(profile => toHarnessProfileView(profile)),
        current: typeof host.options.harnessProfile === 'string' ? host.options.harnessProfile : undefined
    };
}

export async function currentHarnessProfile(host: HarnessRpcHost): Promise<any> {
    const reference = host.options.harnessProfile;
    const resolved = reference
        ? resolveHarnessProfile(reference) ?? snapshotHarnessProfile(host.options, resolveCurrentProfileName(host))
        : snapshotHarnessProfile(host.options, resolveCurrentProfileName(host));
    return {
        profile: toHarnessProfileView(resolved),
        reference: typeof reference === 'string' ? reference : undefined
    };
}

export async function diffHarnessProfilesView(host: HarnessRpcHost, params: any): Promise<any> {
    const fromName = typeof params?.from === 'string' && params.from.trim() ? params.from.trim() : 'default';
    const toName = typeof params?.to === 'string' && params.to.trim() ? params.to.trim() : 'current';
    const registry = getBuiltinHarnessProfiles();
    const from = fromName === 'current' ? snapshotHarnessProfile(host.options, 'current') : registry[fromName];
    const to = toName === 'current' ? snapshotHarnessProfile(host.options, 'current') : registry[toName];
    if (!from || !to) {
        return { error: `Unknown harness profile: '${!from ? fromName : toName}'` };
    }
    return { from: fromName, to: toName, diff: diffHarnessProfiles(from, to) };
}

function resolveCurrentProfileName(host: HarnessRpcHost): string {
    return typeof host.options.harnessProfile === 'string' && host.options.harnessProfile.trim()
        ? host.options.harnessProfile.trim()
        : 'default';
}

function toHarnessProfileView(profile: HarnessProfile): Record<string, any> {
    return {
        name: profile.name,
        version: profile.version,
        requireApproval: profile.requireApproval,
        sandbox: profile.sandbox,
        maxRepairRounds: profile.maxRepairRounds,
        maxLoopRecoveries: profile.maxLoopRecoveries,
        verificationWriteTools: profile.verificationWriteTools,
        granularCategories: profile.granularCategories,
        formatter: profile.formatter
    };
}
