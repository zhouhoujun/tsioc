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
     * Messages plus the gateway's scanned-session count and total cross-session
     * message count (for paging). The Teams route shows the real scan scope
     * instead of inferring it from the result rows.
     */
    async listWithStats(limit = 50, offset = 0): Promise<{ messages: AgentWebCrossSessionMessage[]; scannedSessions: number; total: number }> {
        const start = Math.max(0, Math.floor(Number(offset) || 0));
        const result = await requestAgentWebRpc(this.config, 'session.message.list', {
            limit: Math.max(1, Math.min(200, Number(limit) || 50)),
            ...(start > 0 ? { offset: start } : {})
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
        const rawTotal = Number(result?.total);
        const total = Number.isFinite(rawTotal) ? Math.max(messages.length, rawTotal) : messages.length;
        return { messages, scannedSessions: Math.max(0, Number(result?.scannedSessions) || 0), total };
    }

    /**
     * Deliver a message to another session (same `session.message.send` the
     * terminal `/msg` uses). Append-only by default; `wake` starts a turn in
     * the target when the caller owns it.
     */
    async send(
        sessionId: string,
        text: string,
        options: { wake?: boolean } = {}
    ): Promise<{ sessionId: string; messageId: string; woken: boolean }> {
        const target = String(sessionId || '').trim();
        const body = String(text || '').trim();
        if (!target || !body) {
            throw new Error('A target session and a message are required.');
        }
        const result = await requestAgentWebRpc(this.config, 'session.message.send', {
            sessionId: target,
            text: body,
            ...(options.wake ? { wake: true } : {})
        });
        return {
            sessionId: String(result?.sessionId || target),
            messageId: String(result?.messageId || ''),
            woken: result?.woken === true
        };
    }
}
