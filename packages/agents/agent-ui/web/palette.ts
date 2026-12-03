import type { AgentWebSessionSearchMatch, AgentWebSessionSummary } from '../web-console/session-catalog';

/**
 * Global command palette (Ctrl/Cmd+K).
 *
 * The shell owns navigation and data; this module is a pure projection so the
 * ranked items can be unit-tested without a browser.
 */
export interface AgentWebPaletteItem {
    id: string;
    kind: 'session' | 'message' | 'command';
    label: string;
    detail?: string;
    /** Session/message target, resolved through the shared catalog route. */
    url?: string;
    /** Command to dispatch into the mounted console. */
    command?: string;
}

export interface AgentWebPaletteCommand {
    id: string;
    label: string;
    detail?: string;
    command?: string;
}

export interface AgentWebPaletteInput {
    query: string;
    sessions: readonly AgentWebSessionSummary[];
    matches?: readonly AgentWebSessionSearchMatch[];
    commands?: readonly AgentWebPaletteCommand[];
    route: (projectId: string, sessionId: string) => string;
    prefix?: string;
    limit?: number;
}

function includes(haystack: string, needle: string): boolean {
    return haystack.toLowerCase().includes(needle);
}

/** Build the ranked palette list for the current query. */
export function buildAgentWebPalette(input: AgentWebPaletteInput): AgentWebPaletteItem[] {
    const query = String(input.query || '').trim().toLowerCase();
    const limit = Math.max(1, Math.floor(Number(input.limit) || 12));
    const prefix = String(input.prefix || '');
    const commandQuery = query.startsWith('/') ? query.slice(1) : '';
    const items: AgentWebPaletteItem[] = [];
    const seen = new Set<string>();

    const push = (item: AgentWebPaletteItem): void => {
        if (!item.id || seen.has(item.id) || items.length >= limit) {
            return;
        }
        seen.add(item.id);
        items.push(item);
    };

    if (!commandQuery) {
        for (const session of input.sessions) {
            const haystack = `${session.title} ${session.id} ${session.projectId}`;
            if (query && !includes(haystack, query)) {
                continue;
            }
            push({
                id: `session:${session.id}`,
                kind: 'session',
                label: session.title || session.id,
                detail: [session.pinned ? prefix : '', session.projectId].filter(Boolean).join(' '),
                url: input.route(session.projectId, session.id)
            });
        }
        for (const match of input.matches || []) {
            if (!query) {
                continue;
            }
            push({
                id: `message:${match.sessionId}:${match.snippet.slice(0, 24)}`,
                kind: 'message',
                label: match.snippet || match.title || match.sessionId,
                detail: match.title || match.projectId,
                url: input.route(match.projectId, match.sessionId)
            });
        }
    }

    for (const command of input.commands || []) {
        if (query && !commandQuery && !includes(`${command.label} ${command.detail || ''}`, query)) {
            continue;
        }
        if (commandQuery && !includes(`${command.label} ${command.command || ''} ${command.detail || ''}`, commandQuery)) {
            continue;
        }
        push({
            id: `command:${command.id}`,
            kind: 'command',
            label: command.label,
            detail: command.detail,
            command: command.command
        });
    }

    return items;
}

/** Stable highlight index after a filtered list changes. */
export function clampAgentWebPaletteIndex(index: number, length: number): number {
    if (length <= 0) {
        return 0;
    }
    return Math.min(Math.max(0, Math.floor(Number(index) || 0)), length - 1);
}
