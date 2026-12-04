import type { AgentWebSessionSummary } from '../web-console/session-catalog';
import type { WebShellTab } from './shell-model';

/** Open tab ids are per workspace so switching projects keeps its own strip. */
export function webShellTabsKey(workspace: string): string {
    return `tsdi-agent-web-tabs:${workspace || 'workspace'}`;
}

export function readWebShellTabIds(workspace: string, storage: Pick<Storage, 'getItem'> = localStorage): string[] {
    try {
        const parsed = JSON.parse(storage.getItem(webShellTabsKey(workspace)) || '[]');
        return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
    } catch {
        return [];
    }
}

export function writeWebShellTabIds(workspace: string, ids: string[], storage: Pick<Storage, 'setItem'> = localStorage): void {
    try {
        storage.setItem(webShellTabsKey(workspace), JSON.stringify(ids));
    } catch {
        // Storage can be unavailable in private/embedded contexts.
    }
}

export interface WebShellTabInput {
    /** Restored or currently open ids, in strip order. */
    ids: string[];
    sessions: AgentWebSessionSummary[];
    /** Session id from the routed URL, when the route is a session. */
    activeId: string;
    /** Project fallback for the active session before the catalog catches up. */
    activeProjectId?: string;
    /** Title fallback for sessions that are not in the catalog yet. */
    titleOf?(id: string): string | undefined;
}

/**
 * Project the open ids onto catalog sessions. Unknown ids are dropped, except
 * the routed session which stays visible while its catalog entry loads.
 */
export function resolveWebShellTabs(input: WebShellTabInput): WebShellTab[] {
    const byId = new Map(input.sessions.map(session => [session.id, session]));
    let ids = input.ids;
    if (input.activeId && !ids.includes(input.activeId)) {
        ids = [input.activeId, ...ids];
    }
    if (!ids.length && input.sessions[0]) {
        ids = [input.sessions[0].id];
    }
    const tabs: WebShellTab[] = [];
    for (const id of ids) {
        const session = byId.get(id);
        if (!session) {
            if (id === input.activeId) {
                tabs.push({
                    id,
                    title: input.titleOf?.(id) || id.slice(0, 12),
                    projectId: input.activeProjectId || 'workspace',
                    active: true
                });
            }
            continue;
        }
        tabs.push({
            id,
            title: session.title || input.titleOf?.(id) || id.slice(0, 12),
            projectId: session.projectId,
            active: id === input.activeId
        });
    }
    return tabs;
}
