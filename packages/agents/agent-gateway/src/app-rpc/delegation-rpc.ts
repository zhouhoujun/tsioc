import type { AppRpcRequestContext } from '../contracts/AppRpc';
import type { DelegationEdgeRecord, DelegationEdgeStatus, DelegationTreeNode } from '@tsdi/agent';
import { requireSessionId } from './request-helpers';

interface DelegationRpcHost {
    delegation?: any;
    owners: { listOwned(ids: string[], principalId?: string): Promise<string[]> };
    ensureSessionAccess(sessionId: string, context: any): Promise<void>;
}

export async function getDelegationTree(host: DelegationRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.delegation) return { tree: null };
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const status = parseDelegationStatus(params?.status);
    const depthRaw = Number(params?.depth);
    const depth = Number.isFinite(depthRaw) && depthRaw >= 0 ? Math.min(Math.floor(depthRaw), 100) : undefined;
    return { sessionId, tree: toDelegationTreeView(await host.delegation.tree(sessionId, { status, depth })) };
}

export async function getDelegationLineage(host: DelegationRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.delegation) return { lineage: [] };
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const limitRaw = Number(params?.limit);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 200) : undefined;
    const lineage = await host.delegation.ancestors(sessionId, { limit });
    return { sessionId, lineage: lineage.map(toDelegationEdgeView) };
}

export async function getDelegationChildren(host: DelegationRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.delegation) return { children: [] };
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const status = parseDelegationStatus(params?.status);
    const limitRaw = Number(params?.limit);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 200) : undefined;
    const children = await host.delegation.children(sessionId, { status, limit });
    return { sessionId, children: children.map(toDelegationEdgeView) };
}

export async function getDelegationList(host: DelegationRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    if (!host.delegation) return { edges: [] };
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim() ? params.sessionId.trim() : undefined;
    if (sessionId) await host.ensureSessionAccess(sessionId, context);
    const limitRaw = Number(params?.limit);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 200) : 200;
    const offsetRaw = Number(params?.offset);
    const offset = Number.isFinite(offsetRaw) && offsetRaw >= 0 ? Math.floor(offsetRaw) : 0;
    let edges = await host.delegation.list({ sessionId, limit, offset });
    if (!sessionId && context.principalId) {
        const involved: string[] = Array.from(new Set<string>(edges.flatMap((edge: DelegationEdgeRecord) => [edge.parentSessionId, edge.childSessionId])));
        const ownedIds = await host.owners.listOwned(involved, context.principalId);
        const owned = new Set(ownedIds);
        edges = edges.filter((edge: DelegationEdgeRecord) => owned.has(edge.parentSessionId) || owned.has(edge.childSessionId));
    }
    return { edges: edges.map(toDelegationEdgeView) };
}

function parseDelegationStatus(status: unknown): DelegationEdgeStatus | DelegationEdgeStatus[] | undefined {
    const isStatus = (value: unknown): value is DelegationEdgeStatus =>
        typeof value === 'string' && ['active', 'completed', 'failed', 'cancelled'].includes(value);
    if (typeof status === 'string') {
        const values = status.split(',').map(value => value.trim()).filter(isStatus);
        if (!values.length) return undefined;
        return values.length === 1 ? values[0] : values;
    }
    if (Array.isArray(status)) {
        const values = status.filter(isStatus);
        return values.length ? values : undefined;
    }
    return undefined;
}

function toDelegationEdgeView(edge: DelegationEdgeRecord): Record<string, any> {
    return {
        id: edge.id,
        parentSessionId: edge.parentSessionId,
        childSessionId: edge.childSessionId,
        kind: edge.kind ?? null,
        status: edge.status,
        createdAt: edge.createdAt,
        completedAt: edge.completedAt ?? null,
        metadata: edge.metadata ?? null
    };
}

function toDelegationTreeView(node: DelegationTreeNode): Record<string, any> {
    return {
        sessionId: node.sessionId,
        edgeId: node.edgeId ?? null,
        kind: node.kind ?? null,
        status: node.status ?? null,
        createdAt: node.createdAt ?? null,
        completedAt: node.completedAt ?? null,
        metadata: node.metadata ?? null,
        children: node.children.map(toDelegationTreeView)
    };
}
