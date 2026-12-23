import { InjectToken } from '@tsdi/ioc';

/** One cross-session message shown by the shared Teams view. */
export interface CrossSessionMessage {
    messageId: string;
    sessionId: string;
    fromSessionId?: string;
    content: string;
    createdAt: number;
}

/** Session option used by the Teams composer and title lookup. */
export interface TeamSessionSummary {
    id: string;
    title?: string;
    projectId?: string;
    archived?: boolean;
}

/** One page of cross-session messages plus gateway scan metadata. */
export interface TeamsPageResult {
    messages: CrossSessionMessage[];
    scannedSessions: number;
    total?: number;
}

/**
 * Platform-neutral Teams data/navigation adapter.
 * Web supplies the gateway RPC + router implementation; console/TUI hosts can
 * bind the same component to their own session store.
 */
export interface TeamsAdapter {
    listMessages(limit: number, offset?: number): Promise<TeamsPageResult>;
    listSessions(): Promise<TeamSessionSummary[]>;
    sendMessage(sessionId: string, text: string, options?: { wake?: boolean }): Promise<{ woken?: boolean }>;
    openSession(projectId: string, sessionId: string): void;
}

export const AGENT_TEAMS_ADAPTER = new InjectToken<TeamsAdapter>('AGENT_TEAMS_ADAPTER');
