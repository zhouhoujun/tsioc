import { Inject, Injectable } from '@tsdi/ioc';
import { AGENT_WEB_CONFIG, AgentWebConfig } from './web-config';
import { requestAgentWebRpc } from './agent-web-client';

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
        return (await this.listWithStats(limit)).messages;
    }

    /**
     * Messages plus the gateway's scanned-session count. The Teams route shows
     * the real scan scope instead of inferring it from the result rows.
     */
    async listWithStats(limit = 50): Promise<{ messages: AgentWebCrossSessionMessage[]; scannedSessions: number }> {
        const result = await requestAgentWebRpc(this.config, 'session.message.list', {
            limit: Math.max(1, Math.min(200, Number(limit) || 50))
        });
        const messages = (Array.isArray(result?.messages) ? result.messages : [])
            .map((item: any) => ({
                messageId: String(item?.messageId || ''),
                sessionId: String(item?.sessionId || ''),
                fromSessionId: item?.fromSessionId ? String(item.fromSessionId) : undefined,
                content: String(item?.content || ''),
                createdAt: Number(item?.createdAt) || 0
            }))
            .filter((item: AgentWebCrossSessionMessage) => item.messageId && item.sessionId);
        return { messages, scannedSessions: Math.max(0, Number(result?.scannedSessions) || 0) };
    }
}
