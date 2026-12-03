import { Inject, Injectable } from '@tsdi/ioc';
import { AGENT_WEB_CONFIG, AgentWebConfig } from './web-config';

export interface AgentWebSessionSummary {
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

export interface AgentWebSessionSearchMatch {
    sessionId: string;
    projectId: string;
    snippet: string;
    count: number;
    updatedAt: number;
    title?: string;
}

/**
 * Shared browser data service for the session catalog.
 *
 * Home and the routed console both read sessions through here, so the browser
 * does not keep a second projection or call `session.list` with its own shape.
 */
@Injectable()
export class AgentWebSessionCatalogService {
    constructor(@Inject(AGENT_WEB_CONFIG) private readonly config: AgentWebConfig) { }

    async list(options: { includeArchived?: boolean } = {}): Promise<AgentWebSessionSummary[]> {
        const sessions = await this.rpc('session.list', options.includeArchived ? { includeArchived: true } : {});
        return (Array.isArray(sessions) ? sessions : [])
            .map((item: any) => ({
                id: String(item?.id || item?.sessionId || ''),
                title: String(item?.title || item?.summary || ''),
                projectId: String(item?.projectId || item?.projectKey || 'workspace'),
                lastActiveAt: Number(item?.lastActiveAt || 0),
                status: String(item?.threadStatus || item?.status || ''),
                pinned: item?.pinned === true,
                archived: item?.archived === true,
                workspace: String(item?.workspace || '')
            }))
            .filter(item => item.id)
            .sort((left, right) => right.lastActiveAt - left.lastActiveAt);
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

    /** Count pending approvals across the workspace for the Home attention strip. */
    async pendingApprovalCount(): Promise<number> {
        const result = await this.rpc('approval.list', {});
        return Array.isArray(result?.requests) ? result.requests.length : 0;
    }

    /** Cross-session message search used by the global command palette. */
    async search(query: string): Promise<AgentWebSessionSearchMatch[]> {
        const value = String(query || '').trim();
        if (!value) {
            return [];
        }
        const results = await this.rpc('session.search', { query: value, limit: 20 });
        return (Array.isArray(results) ? results : [])
            .map((item: any) => ({
                sessionId: String(item?.sessionId || ''),
                projectId: String(item?.projectId || item?.projectKey || item?.workspace || 'workspace'),
                snippet: String(item?.snippet || item?.summary || ''),
                count: Number(item?.count || 0),
                updatedAt: Number(item?.updatedAt || 0),
                title: String(item?.title || item?.summary || '')
            }))
            .filter(item => item.sessionId);
    }

    async create(workspace?: string): Promise<AgentWebSessionSummary | null> {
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

    async ensure(): Promise<AgentWebSessionSummary | null> {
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

    protected async rpc(method: string, params: Record<string, unknown>): Promise<any> {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (this.config.token) {
            headers.Authorization = `Bearer ${this.config.token}`;
        }
        const response = await fetch(`${this.config.baseUrl.replace(/\/+$/, '')}/rpc`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload?.error) {
            throw new Error(payload?.error?.message || `HTTP ${response.status}`);
        }
        return payload.result;
    }
}
