import { Inject, Injectable } from '@tsdi/ioc';
import { AGENT_WEB_CONFIG, AgentWebConfig } from './web-config';

export interface AgentWebCrossSessionMessage {
    messageId: string;
    sessionId: string;
    fromSessionId?: string;
    content: string;
    createdAt: number;
}

/** Shared data service for the read-only Teams page. */
@Injectable()
export class AgentWebTeamsService {
    constructor(@Inject(AGENT_WEB_CONFIG) private readonly config: AgentWebConfig) { }

    async list(limit = 50): Promise<AgentWebCrossSessionMessage[]> {
        const result = await this.rpc('session.message.list', {
            limit: Math.max(1, Math.min(200, Number(limit) || 50))
        });
        return (Array.isArray(result?.messages) ? result.messages : [])
            .map((item: any) => ({
                messageId: String(item?.messageId || ''),
                sessionId: String(item?.sessionId || ''),
                fromSessionId: item?.fromSessionId ? String(item.fromSessionId) : undefined,
                content: String(item?.content || ''),
                createdAt: Number(item?.createdAt) || 0
            }))
            .filter((item: AgentWebCrossSessionMessage) => item.messageId && item.sessionId);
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
