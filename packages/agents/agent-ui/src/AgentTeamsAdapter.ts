import { InjectToken } from '@tsdi/ioc';

/** One cross-session message shown by the shared Teams view. */
export interface AgentCrossSessionMessage {
    messageId: string;
    sessionId: string;
    fromSessionId?: string;
    content: string;
    createdAt: number;
}

/** Session option used by the Teams composer and title lookup. */
export interface AgentTeamSessionSummary {
    id: string;
    title?: string;
    projectId?: string;
    archived?: boolean;
}

/** One page of cross-session messages plus gateway scan metadata. */
export interface AgentTeamsPageResult {
    messages: AgentCrossSessionMessage[];
    scannedSessions: number;
    total?: number;
}

/**
 * Platform-neutral Teams data/navigation adapter.
 * Web supplies the gateway RPC + router implementation; console/TUI hosts can
 * bind the same component to their own session store.
 */
export interface AgentTeamsAdapter {
    listMessages(limit: number, offset?: number): Promise<AgentTeamsPageResult>;
    listSessions(): Promise<AgentTeamSessionSummary[]>;
    sendMessage(sessionId: string, text: string, options?: { wake?: boolean }): Promise<{ woken?: boolean }>;
    openSession(projectId: string, sessionId: string): void;
}

export const AGENT_TEAMS_ADAPTER = new InjectToken<AgentTeamsAdapter>('AGENT_TEAMS_ADAPTER');
