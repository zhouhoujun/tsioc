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

/** Shell surface used by the tab actions; the component satisfies it. */
export interface WebShellSessionHost {
    sessionTabs: WebShellTab[];
    catalog: {
        create(): Promise<AgentWebSessionSummary | null | undefined>;
        route(projectId?: string, sessionId?: string): string;
    };
    router: { url?: string; navigateByUrl(url: string): unknown };
    persistTabs(): void;
}

export function openWebShellTab(host: { catalog: WebShellSessionHost['catalog']; router: WebShellSessionHost['router'] }, tab: WebShellTab): void {
    const url = host.catalog.route(tab.projectId, tab.id);
    if (url !== host.router.url) {
        void host.router.navigateByUrl(url);
    }
}

export async function createWebShellSession(host: WebShellSessionHost): Promise<void> {
    const created = await host.catalog.create();
    if (!created) {
        return;
    }
    if (!host.sessionTabs.some(tab => tab.id === created.id)) {
        host.sessionTabs = [...host.sessionTabs, {
            id: created.id,
            title: created.title || created.id.slice(0, 12),
            projectId: created.projectId,
            active: false
        }];
        host.persistTabs();
    }
    await host.router.navigateByUrl(host.catalog.route(created.projectId, created.id));
}

/** Shell surface used by the tab drag handlers; the component satisfies it. */
export interface WebShellTabDragHost {
    sessionTabs: WebShellTab[];
    draggingTabId: string;
    dragOverTabId: string;
    persistTabs(): void;
}

export function startWebShellTabDrag(host: WebShellTabDragHost, id: string, event?: DragEvent): void {
    const target = event?.target as Element | null;
    if (target?.closest?.('.agent-web-shell-tab-close, [data-no-drag], input, textarea')) {
        event?.preventDefault?.();
        return;
    }
    host.draggingTabId = id;
    host.dragOverTabId = '';
    if (event?.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', id);
    }
}

export function overWebShellTabDrag(host: WebShellTabDragHost, id: string, event?: DragEvent): void {
    if (!host.draggingTabId || host.draggingTabId === id) {
        return;
    }
    event?.preventDefault?.();
    if (event?.dataTransfer) {
        event.dataTransfer.dropEffect = 'move';
    }
    host.dragOverTabId = id;
}

export function dropWebShellTab(host: WebShellTabDragHost, id: string, event?: DragEvent): void {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    const from = host.sessionTabs.findIndex(tab => tab.id === host.draggingTabId);
    const to = host.sessionTabs.findIndex(tab => tab.id === id);
    host.draggingTabId = '';
    host.dragOverTabId = '';
    if (from < 0 || to < 0 || from === to) {
        return;
    }
    const next = host.sessionTabs.slice();
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    host.sessionTabs = next;
    host.persistTabs();
}

export function endWebShellTabDrag(host: WebShellTabDragHost): void {
    host.draggingTabId = '';
    host.dragOverTabId = '';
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
