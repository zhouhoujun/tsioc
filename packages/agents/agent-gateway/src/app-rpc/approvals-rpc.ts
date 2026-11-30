import { AppRpcError } from '../contracts/AppRpc';
import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { optionalSessionId, requireString } from './request-helpers';

interface ApprovalsRpcHost {
    approvalManager?: {
        getPending(): any[];
        approve(requestId: string): boolean;
        reject(requestId: string, feedback?: string): boolean;
    } | null;
    owners: { listOwned(ids: string[], principalId?: string): Promise<string[]> };
    ensureSessionAccess(sessionId: string, context: any): Promise<void>;
}

export async function listApprovals(host: ApprovalsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.approvalManager) {
        return { sessionId: null, requests: [] };
    }
    const sessionId = optionalSessionId(params);
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context);
    }
    const requests = host.approvalManager.getPending();
    const scoped = sessionId
        ? requests.filter((request: any) => request.sessionId === sessionId)
        : requests;
    if (!context.principalId) {
        return { sessionId: sessionId ?? null, requests: scoped };
    }
    const sessionIds: string[] = Array.from(new Set<string>(scoped.map((request: any) => String(request.sessionId))));
    const ownedIds = await host.owners.listOwned(sessionIds, context.principalId);
    const owned = new Set(ownedIds);
    return {
        sessionId: sessionId ?? null,
        requests: scoped.filter((request: any) => owned.has(request.sessionId))
    };
}

export async function decideApproval(host: ApprovalsRpcHost, params: any, context: AppRpcRequestContext, approve: boolean): Promise<any> {
    const requestId = requireString(params?.requestId ?? params?.id, 'requestId');
    if (!host.approvalManager) {
        throw new AppRpcError(-32004, 'Approval is not configured');
    }
    const pending = host.approvalManager.getPending().find((request: any) => request.id === requestId);
    if (!pending) {
        return { requestId, applied: false };
    }
    await host.ensureSessionAccess(pending.sessionId, context);
    const applied = approve ? host.approvalManager.approve(requestId)
        : host.approvalManager.reject(requestId, typeof params?.feedback === 'string' ? params.feedback : undefined);
    return {
        requestId,
        sessionId: pending.sessionId,
        applied,
        decision: approve ? 'approved' : 'denied'
    };
}
