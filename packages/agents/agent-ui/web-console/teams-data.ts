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
        const result = await requestAgentWebRpc(this.config, 'session.message.list', {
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
}
