import type { AgentPaletteContentMatch, AgentPaletteSearchMatch, AgentPaletteSession, AgentPaletteSymbol } from './AgentCommandPaletteAdapter';


function projectLabel(projectId: string): string {
    const value = String(projectId || '').replace(/^workspace:/, '').replace(/[\\/]+$/, '');
    const parts = value.split(/[\\/]+/).filter(Boolean);
    return parts[parts.length - 1] || value || 'Workspace';
}

/**
 * Global command palette (Ctrl/Cmd+K).
 *
 * The shell owns navigation and data; this module is a pure projection so the
 * ranked items can be unit-tested without a browser.
 */
export interface AgentWebPaletteItem {
    id: string;
    kind: 'session' | 'message' | 'file' | 'content' | 'symbol' | 'command';
    label: string;
    detail?: string;
    /** Session/message target, resolved through the shared catalog route. */
    url?: string;
    /** Command to dispatch into the mounted console. */
    command?: string;
    /** Workspace-relative file path opened in the files drawer. */
    file?: string;
    /** 1-based line for a content match. */
    line?: number;
}

export interface AgentWebPaletteCommand {
    id: string;
    label: string;
    detail?: string;
    command?: string;
}

export interface AgentWebPaletteInput {
    query: string;
    sessions: readonly AgentPaletteSession[];
    matches?: readonly AgentPaletteSearchMatch[];
    commands?: readonly AgentWebPaletteCommand[];
    files?: readonly string[];
    content?: readonly AgentPaletteContentMatch[];
    symbols?: readonly AgentPaletteSymbol[];
    /** Localized label for sessions without a topic/title yet. */
    untitledTitle?: string;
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
        // Files rank first for a text query (paths are the most specific match);
        // sessions keep the empty-query recency order.
        for (const file of input.files || []) {
            push({
                id: `file:${file}`,
                kind: 'file',
                label: file,
                detail: prefix,
                file
            });
        }
        for (const symbol of input.symbols || []) {
            push({
                id: `symbol:${symbol.path}:${symbol.line}:${symbol.name}`,
                kind: 'symbol',
                label: symbol.name,
                detail: [symbol.kind, `${symbol.path}:${symbol.line}`].filter(Boolean).join(' · '),
                file: symbol.path,
                line: symbol.line
            });
        }
        for (const match of input.content || []) {
            push({
                id: `content:${match.path}:${match.line}:${match.text.slice(0, 16)}`,
                kind: 'content',
                label: `${match.path}:${match.line}`,
                detail: match.text,
                file: match.path,
                line: match.line
            });
        }
        for (const session of input.sessions) {
            const haystack = `${session.title} ${session.id} ${session.projectId}`;
            if (query && !includes(haystack, query)) {
                continue;
            }
            push({
                id: `session:${session.id}`,
                kind: 'session',
                label: session.title || input.untitledTitle || 'Session',
                detail: [session.pinned ? prefix : '', projectLabel(session.projectId)].filter(Boolean).join(' '),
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
                detail: match.title || projectLabel(match.projectId),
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

/** Default palette commands; navigation ids are resolved by the shell. */
export function buildAgentWebPaletteCommands(text: (key: string) => string): AgentWebPaletteCommand[] {
    return [
        { id: 'new', label: text('newSession'), command: '' },
        { id: 'home', label: text('home'), command: '' },
        { id: 'automations', label: text('automations'), command: '' },
        { id: 'jump', label: text('jumpToMessage'), command: '/goto' },
        { id: 'previous-message', label: text('previousMessage'), command: '' },
        { id: 'next-message', label: text('nextMessage'), command: '' },
        { id: 'settings', label: text('settings'), command: '' },
        { id: 'teams', label: text('teams'), command: '' },
        { id: 'review', label: text('review'), command: '/review' },
        { id: 'diff', label: text('diff'), command: '/diff' },
        { id: 'share', label: text('share'), command: '/share' },
        { id: 'copy-session-id', label: text('copySessionIdCommand'), command: '' },
        { id: 'copy-project-id', label: text('copyProjectIdCommand'), command: '' },
        { id: 'help', label: text('help'), command: '/help' }
    ];
}

/** Stable highlight index after a filtered list changes. */
export function clampAgentWebPaletteIndex(index: number, length: number): number {
    if (length <= 0) {
        return 0;
    }
    return Math.min(Math.max(0, Math.floor(Number(index) || 0)), length - 1);
}
