import { Inject, Injectable } from '@tsdi/ioc';
import { WEB_CONFIG, WebConfig } from './web-config';
import { map, type Observable } from 'rxjs';
import { observeWebRpc, requestWebRpc, type WebRequestOptions } from './agent-web-client';
import { resolveWebSessionProjectId } from './session-project';

export interface WebSessionSummary {
    id: string;
    title: string;
    projectId: string;
    lastActiveAt: number;
    /** Persisted thread status (`active`, `blocked`, `completed`, …). */
    status?: string;
    pinned?: boolean;
    archived?: boolean;
    workspace?: string;
}

export interface WebPendingApproval {
    id: string;
    sessionId: string;
    toolName: string;
    summary: string;
}

export interface WebSessionSearchMatch {
    sessionId: string;
    projectId: string;
    snippet: string;
    count: number;
    updatedAt: number;
    title?: string;
}

function normalizeAgentWebSessions(sessions: any): WebSessionSummary[] {
    return (Array.isArray(sessions) ? sessions : [])
        .map((item: any) => ({
            id: String(item?.id || item?.sessionId || ''),
            title: String(item?.title || item?.summary || item?.rootRequest || item?.focusSummary || ''),
            projectId: resolveWebSessionProjectId(item),
            lastActiveAt: Number(item?.lastActiveAt || 0),
            status: String(item?.threadStatus || item?.status || ''),
            pinned: item?.pinned === true,
            archived: item?.archived === true,
            workspace: String(item?.workspace || '')
        }))
        .filter(item => item.id)
        .sort((left, right) => right.lastActiveAt - left.lastActiveAt);
}

function normalizeWebPendingApprovals(result: any): WebPendingApproval[] {
    const requests = Array.isArray(result?.requests) ? result.requests : [];
    return requests.map((item: any) => ({
        id: String(item?.id || ''),
        sessionId: String(item?.sessionId || ''),
        toolName: String(item?.toolName || ''),
        summary: String(item?.summary || item?.inputSummary || '')
    }));
}

/**
 * Shared browser data service for the session catalog.
 *
 * Home and the routed console both read sessions through here, so the browser
 * does not keep a second projection or call `session.list` with its own shape.
 */
@Injectable()
export class WebSessionCatalogService {
    constructor(@Inject(WEB_CONFIG) private readonly config: WebConfig) { }

    async list(options: { includeArchived?: boolean } = {}): Promise<WebSessionSummary[]> {
        const sessions = await this.rpc('session.list', options.includeArchived ? { includeArchived: true } : {});
        return normalizeAgentWebSessions(sessions);
    }

    /** Cold Observable data source for reactive session catalog bindings. */
    list$(options: { includeArchived?: boolean } = {}): Observable<WebSessionSummary[]> {
        return this.observeRpc('session.list', options.includeArchived ? { includeArchived: true } : {})
            .pipe(map(normalizeAgentWebSessions));
    }

    async setTitle(sessionId: string, title: string): Promise<void> {
        await this.rpc('session.set_title', { sessionId, title });
    }

    async setPinned(sessionId: string, pinned: boolean): Promise<void> {
        await this.rpc('session.set_pinned', { sessionId, pinned });
    }

    async setArchived(sessionId: string, archived = true): Promise<void> {
        await this.rpc('session.set_archived', { sessionId, archived });
    }

    /** Export the transcript for download in the browser. */
    async exportSession(sessionId: string, format: 'json' | 'jsonl' = 'json'): Promise<{ fileName: string; content: string; contentType: string }> {
        const result = await this.rpc('session.export', { sessionId, format });
        return {
            fileName: String(result?.fileName || `agent-session-${sessionId}.${format}`),
            content: String(result?.content || ''),
            contentType: String(result?.contentType || 'application/json; charset=utf-8')
        };
    }

    /** Pending approvals across the workspace, used for Home attention cues. */
    async pendingApprovals(): Promise<WebPendingApproval[]> {
        const result = await this.rpc('approval.list', {});
        return normalizeWebPendingApprovals(result);
    }

    /** Cold Observable data source for pending-approval attention bindings. */
    pendingApprovals$(): Observable<WebPendingApproval[]> {
        return this.observeRpc('approval.list', {}).pipe(map(normalizeWebPendingApprovals));
    }

    /** Count pending approvals across the workspace for the Home attention strip. */
    async pendingApprovalCount(): Promise<number> {
        return (await this.pendingApprovals()).length;
    }

    /** Cross-session message search used by the global command palette. */
    async search(query: string, options?: WebRequestOptions): Promise<WebSessionSearchMatch[]> {
        const value = String(query || '').trim();
        if (!value) {
            return [];
        }
        const results = await this.rpc('session.search', { query: value, limit: 20 }, options);
        return (Array.isArray(results) ? results : [])
            .map((item: any) => ({
                sessionId: String(item?.sessionId || ''),
                projectId: resolveWebSessionProjectId(item),
                snippet: String(item?.snippet || item?.summary || ''),
                count: Number(item?.count || 0),
                updatedAt: Number(item?.updatedAt || 0),
                title: String(item?.title || item?.summary || '')
            }))
            .filter(item => item.sessionId);
    }

    async create(workspace?: string): Promise<WebSessionSummary | null> {
        const created = await this.rpc('session.create', workspace ? { workspace } : {});
        const id = String(created?.sessionId || created?.id || '');
        if (!id) {
            return null;
        }
        try {
            const sessions = await this.list();
            const found = sessions.find(session => session.id === id);
            if (found) {
                return found;
            }
        } catch {
            // Fall through to the create response shape.
        }
        return {
            id,
            title: String(created?.title || ''),
            projectId: String(created?.projectId || created?.projectKey || (workspace ? `workspace:${workspace}` : 'workspace')),
            lastActiveAt: Date.now()
        };
    }

    async ensure(): Promise<WebSessionSummary | null> {
        const sessions = await this.list();
        if (sessions.length) {
            return sessions[0];
        }
        return this.create();
    }

    /** Canonical session URL shared by Home and the console. */
    route(projectId: string, sessionId: string): string {
        return `/server/${this.encodeBase64(projectId || 'workspace')}/session/${encodeURIComponent(sessionId)}`;
    }

    protected encodeBase64(value: string): string {
        const bytes = new TextEncoder().encode(value);
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
    }

    protected rpc(method: string, params: Record<string, unknown>, options?: WebRequestOptions): Promise<any> {
        return requestWebRpc(this.config, method, params, options);
    }

    protected observeRpc(method: string, params: Record<string, unknown>, options?: WebRequestOptions): Observable<any> {
        return observeWebRpc(this.config, method, params, options);
    }
}
