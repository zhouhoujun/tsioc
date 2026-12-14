import type { AgentWebSessionSummary } from '../web-console/session-catalog';
import type { AgentWebConfig } from '../web-console/web-config';
import { loadAgentWebOpenSessionIds, saveAgentWebOpenSessionIds } from '../web-console/ui-prefs';
import type { WebBreadcrumb, WebShellTab } from './shell-model';
import { parseAgentConsoleRoute } from '../web-console/routing';
import type { AgentConsoleTabAttention } from '../src/AgentConsoleTabAttention';
import { AgentConsoleTabAttentionStream } from '../src/AgentConsoleTabAttentionStream';
import { clampUiOverlayPosition } from '@tsdi/components/ui/responsive';

/** Stream turn-settled events into an event-driven tab-title refresh. */
export function createWebShellAttentionStream(
    config: AgentWebConfig,
    host: { sessionTabAttention: Record<string, AgentConsoleTabAttention | undefined> },
    activeId: () => string,
    refresh: () => void
): AgentConsoleTabAttentionStream {
    return new AgentConsoleTabAttentionStream(config, host, activeId, event => {
        if (event.type === 'turn_completed' || event.type === 'turn_cancelled' || event.type === 'error') {
            refresh();
        }
    });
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
    /** Localized label used when a session has no topic/title yet. */
    untitledTitle?: string;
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

export async function createWebShellSession(host: WebShellSessionHost, untitledTitle?: string): Promise<void> {
    const created = await host.catalog.create();
    if (!created) {
        return;
    }
    if (!host.sessionTabs.some(tab => tab.id === created.id)) {
        const title = String(created.title || '').trim();
        host.sessionTabs = [...host.sessionTabs, {
            id: created.id,
            title: title && title !== created.id ? title : (untitledTitle || 'New session'),
            projectId: created.projectId,
            active: false
        }];
        host.persistTabs();
    }
    await host.router.navigateByUrl(host.catalog.route(created.projectId, created.id));
}

/** Shell surface used by the catalog refresh; the component satisfies it. */
export interface WebShellTabRefreshHost {
    sessionTabs: WebShellTab[];
    catalogSessions: AgentWebSessionSummary[];
    titles: Map<string, string>;
    refreshingTabs: boolean;
    config: { workspace?: string };
    /** Localized label used when a session has no topic/title yet. */
    untitledTabTitle?: string;
    /** Workspace-store restore set, used until the first successful projection. */
    restoredTabIds?: string[];
    router: { url?: string };
    catalog: { list(): Promise<AgentWebSessionSummary[]> };
    persistTabs(): void;
}

/** Reload catalog titles and re-project the open ids; returns false when busy. */
export async function refreshWebShellTabs(host: WebShellTabRefreshHost): Promise<boolean> {
    if (host.refreshingTabs) {
        return false;
    }
    host.refreshingTabs = true;
    try {
        const sessions = await host.catalog.list();
        host.catalogSessions = sessions;
        sessions.forEach(session => host.titles.set(
            session.id,
            session.title && session.title !== session.id ? session.title : ''
        ));
        const ids = host.sessionTabs.length ? host.sessionTabs.map(tab => tab.id) : (host.restoredTabIds || []);
        const route = parseAgentConsoleRoute(String(host.router.url || '').split(/[?#]/)[0]);
        host.sessionTabs = resolveWebShellTabs({
            ids,
            sessions,
            activeId: route?.sessionId || '',
            activeProjectId: route?.projectId,
            titleOf: id => host.titles.get(id),
            untitledTitle: host.untitledTabTitle
        });
        host.restoredTabIds = [];
        host.persistTabs();
    } catch {
        // Keep the current strip when the catalog is temporarily unavailable.
    } finally {
        host.refreshingTabs = false;
    }
    return true;
}

/** Shell surface that owns workspace-backed open-tab persistence. */
export interface WebShellTabStoreHost extends WebShellTabRefreshHost {
    config: AgentWebConfig;
    watchTabs?(ids: string[]): void;
    restorePromise?: Promise<void>;
    savedTabSignature?: string;
    tabSaves?: Promise<void>;
}

/** Queue the open-tab list into the workspace UI store, deduping writes. */
export function persistWebShellTabIds(host: WebShellTabStoreHost, ids: string[]): void {
    host.watchTabs?.(ids);
    if (!host.restorePromise) {
        // Never write an empty strip before the workspace restore set loads.
        return;
    }
    const signature = JSON.stringify(ids);
    if (signature === host.savedTabSignature) {
        return;
    }
    host.savedTabSignature = signature;
    const workspace = host.config.workspace || '';
    host.tabSaves = (host.tabSaves || Promise.resolve())
        .then(() => saveAgentWebOpenSessionIds(host.config, workspace, ids))
        .catch(error => console.warn('Unable to save open session tabs', error));
}

/**
 * Load the workspace open-tab list once. The browser keeps this in
 * `ui.json` like the rail layout; localStorage is not a preference store.
 */
export function restoreWebShellTabIds(host: WebShellTabStoreHost): Promise<void> {
    host.restorePromise ??= (async () => {
        try {
            host.restoredTabIds = await loadAgentWebOpenSessionIds(host.config, host.config.workspace || '');
        } catch {
            // A gateway that is temporarily unavailable must not block tabs.
            host.restoredTabIds = [];
        }
        host.savedTabSignature = JSON.stringify(host.restoredTabIds || []);
    })();
    return host.restorePromise;
}

/** Shell surface used by inline tab rename; the component satisfies it. */
export interface WebShellTabRenameHost {
    sessionTabs: WebShellTab[];
    titles: Map<string, string>;
    catalog: { setTitle(sessionId: string, title: string): Promise<void> };
}

export async function renameWebShellTab(host: WebShellTabRenameHost, id: string, title: string): Promise<boolean> {
    const value = String(title || '').trim();
    if (!id || !value) {
        return false;
    }
    try {
        await host.catalog.setTitle(id, value);
    } catch {
        return false;
    }
    host.titles.set(id, value);
    host.sessionTabs = host.sessionTabs.map(tab => tab.id === id ? { ...tab, title: value } : tab);
    return true;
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

/** Close one tab, remembering it for reopen and switching away when active. */
export async function closeWebShellTab(
    host: WebShellRecentTabHost & { catalog: { route(projectId?: string, sessionId?: string): string }; router: { navigateByUrl(url: string): unknown } },
    id: string,
    event?: Event
): Promise<void> {
    event?.stopPropagation?.();
    const index = host.sessionTabs.findIndex(tab => tab.id === id);
    if (index < 0) {
        return;
    }
    rememberClosedWebShellTab(host, host.sessionTabs[index]);
    const wasActive = host.sessionTabs[index].active;
    const remaining = host.sessionTabs.filter(tab => tab.id !== id);
    host.sessionTabs = remaining;
    host.persistTabs();
    if (!wasActive) {
        return;
    }
    const next = remaining[Math.min(index, remaining.length - 1)];
    await host.router.navigateByUrl(next ? host.catalog.route(next.projectId, next.id) : '/home');
}

/** Shell surface used by the recently-closed stack; the component satisfies it. */
export interface WebShellRecentTabHost {
    sessionTabs: WebShellTab[];
    recentlyClosedTabs: WebShellTab[];
    catalogSessions: AgentWebSessionSummary[];
    persistTabs(): void;
    openTab(tab: WebShellTab): void;
}

/** Remember a tab that is about to close (bounded, most recent last). */
export function rememberClosedWebShellTab(host: WebShellRecentTabHost, tab: WebShellTab | undefined): void {
    if (!tab?.id) {
        return;
    }
    const next = host.recentlyClosedTabs.filter(item => item.id !== tab.id);
    next.push({ ...tab, active: false });
    host.recentlyClosedTabs = next.slice(-10);
}

/** Reopen the most recent tab that still exists; false when the stack is empty. */
export function reopenClosedWebShellTab(host: WebShellRecentTabHost): boolean {
    while (host.recentlyClosedTabs.length) {
        const tab = host.recentlyClosedTabs[host.recentlyClosedTabs.length - 1];
        host.recentlyClosedTabs = host.recentlyClosedTabs.slice(0, -1);
        if (!tab?.id) {
            continue;
        }
        if (!host.catalogSessions.some(session => session.id === tab.id)) {
            continue;
        }
        const open = host.sessionTabs.find(item => item.id === tab.id);
        if (open) {
            host.openTab(open);
            return true;
        }
        host.sessionTabs = [...host.sessionTabs, { ...tab, active: false }];
        host.persistTabs();
        host.openTab(tab);
        return true;
    }
    return false;
}

/** Shell surface used by chrome/breadcrumb sync; the component satisfies it. */
export interface WebShellChromeHost {
    currentPath: string;
    trail: WebBreadcrumb[];
    sessionTabs: WebShellTab[];
    titles: Map<string, string>;
    sessionTabAttention: Record<string, AgentConsoleTabAttention | undefined>;
    /** Localized label used when a session has no topic/title yet. */
    untitledTabTitle?: string;
    router: { url?: string };
}

/** Recompute the breadcrumb and clear the active tab's unread marker on visit. */
export function syncWebShellChrome(host: WebShellChromeHost): void {
    const route = parseAgentConsoleRoute(String(host.router.url || '/').split(/[?#]/)[0]);
    const id = route?.sessionId || '';
    const attention = host.sessionTabAttention[id];
    if (attention?.unread) {
        host.sessionTabAttention[id] = { ...attention, unread: false };
    }
    const path = String(host.router.url || '/').split(/[?#]/)[0];
    host.currentPath = path;
    if (path === '/settings') {
        host.trail = [{ label: '', translationKey: 'settings', url: '/settings' }];
        return;
    }
    if (path === '/settings/project') {
        // Keep the workspace settings reachable from the project subpage; the
        // form itself carries the "Project settings" title.
        host.trail = [
            { label: '', translationKey: 'settings', url: '/settings' },
            { label: '', translationKey: 'projectSettings', url: path }
        ];
        return;
    }
    if (path === '/teams') {
        host.trail = [{ label: '', translationKey: 'teams', url: '/teams' }];
        return;
    }
    if (path === '/automations') {
        host.trail = [{ label: '', translationKey: 'automations', url: '/automations' }];
        return;
    }
    if (!route) {
        host.trail = [];
        return;
    }
    const tab = host.sessionTabs.find(item => item.id === route.sessionId);
    const title = tab?.title || host.titles.get(route.sessionId) || host.untitledTabTitle || 'New session';
    // The project is the interactive header entry; the trail only carries the
    // session title so the project name is not a second Home link.
    host.trail = [{ label: title, url: path }];
}

/** Shell surface used by tab context-menu bulk close; the component satisfies it. */
export interface WebShellTabMenuHost {
    sessionTabs: WebShellTab[];
    closeTab(id: string, event?: Event): void | Promise<void>;
}

/** Shell surface used by recently-closed navigation matches the tab strip. */
export interface WebShellTabNavHost {
    sessionTabs: WebShellTab[];
    openTab(tab: WebShellTab): void;
}

export function cycleWebShellTab(host: WebShellTabNavHost, delta: 1 | -1): boolean {
    if (host.sessionTabs.length < 2) {
        return false;
    }
    const active = host.sessionTabs.findIndex(tab => tab.active);
    const index = active >= 0 ? active : 0;
    const next = (index + delta + host.sessionTabs.length) % host.sessionTabs.length;
    host.openTab(host.sessionTabs[next]);
    return true;
}

export function selectWebShellTabIndex(host: WebShellTabNavHost, position: number): boolean {
    const tab = host.sessionTabs[position];
    if (!tab) {
        return false;
    }
    host.openTab(tab);
    return true;
}

/**
 * Global tab-strip shortcuts (TUI aliases): Alt+] / Alt+[ cycle, Alt+1..9
 * select by position. Capture phase means the composer cannot consume them.
 */
export function handleWebShellTabShortcut(host: WebShellTabNavHost, event: KeyboardEvent): boolean {
    if (!event?.altKey || event.ctrlKey || event.metaKey) {
        return false;
    }
    const key = String(event.key || '');
    let handled = false;
    if (key === ']') {
        handled = cycleWebShellTab(host, 1);
    } else if (key === '[') {
        handled = cycleWebShellTab(host, -1);
    } else if (/^[1-9]$/.test(key)) {
        handled = selectWebShellTabIndex(host, Number(key) - 1);
    }
    if (handled) {
        event.preventDefault?.();
        event.stopImmediatePropagation?.();
    }
    return handled;
}

/** Shell surface used by the tab context menu; the component satisfies it. */
export interface WebShellTabContextHost extends WebShellTabMenuHost {
    tabContextId: string;
    tabContextOpen: boolean;
    tabContextX: number;
    tabContextY: number;
    beginTabRename(tab: WebShellTab, event?: Event): void;
}

export function openWebShellTabContext(host: WebShellTabContextHost, id: string, event?: MouseEvent): void {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    host.tabContextId = id;
    const view = (globalThis as { window?: Window }).window;
    const x = Number(event?.clientX) || 8;
    const y = Number(event?.clientY) || 8;
    // Clamp before paint with a conservative menu size; refine from the real
    // rect on the next frame so a right/bottom-edge pointer never overflows.
    const initial = clampUiOverlayPosition({
        x, y,
        width: Math.min(220, Math.max(0, Number(view?.innerWidth) - 16)),
        height: Math.min(260, Math.max(0, Number(view?.innerHeight) - 16)),
        viewportWidth: Number(view?.innerWidth) || 0,
        viewportHeight: Number(view?.innerHeight) || 0
    });
    host.tabContextX = initial.x;
    host.tabContextY = initial.y;
    host.tabContextOpen = true;
    if (view) {
        const frame = view.requestAnimationFrame?.bind(view);
        if (frame) {
            frame(() => {
                const menu = view.document.querySelector('.agent-web-tab-context') as HTMLElement | null;
                const rect = menu?.getBoundingClientRect?.();
                if (!rect?.width && !rect?.height) {
                    return;
                }
                const refined = clampUiOverlayPosition({
                    x: host.tabContextX,
                    y: host.tabContextY,
                    width: rect.width,
                    height: rect.height,
                    viewportWidth: Number(view.innerWidth) || 0,
                    viewportHeight: Number(view.innerHeight) || 0
                });
                host.tabContextX = refined.x;
                host.tabContextY = refined.y;
            });
        }
    }
}

export function runWebShellTabContext(
    host: WebShellTabContextHost,
    action: 'rename' | 'close' | 'closeOthers' | 'closeRight'
): void {
    const tab = host.sessionTabs.find(item => item.id === host.tabContextId);
    host.tabContextOpen = false;
    if (!tab) {
        return;
    }
    if (action === 'rename') {
        host.beginTabRename(tab);
        return;
    }
    void closeWebShellTabs(host, tab.id, action);
}

/** Close one tab / every other tab / every tab to the right (TUI tab-bar parity). */
export async function closeWebShellTabs(
    host: WebShellTabMenuHost,
    id: string,
    scope: 'close' | 'closeOthers' | 'closeRight'
): Promise<void> {
    const ids = host.sessionTabs.map(tab => tab.id);
    const index = ids.indexOf(id);
    const targets = scope === 'close'
        ? [id]
        : scope === 'closeOthers'
            ? ids.filter(candidate => candidate !== id)
            : index >= 0 ? ids.slice(index + 1) : [];
    for (const target of targets) {
        await host.closeTab(target);
    }
}

/**
 * Project the open ids onto catalog sessions. Unknown ids are dropped, except
 * the routed session which stays visible while its catalog entry loads.
 */
export function resolveWebShellTabs(input: WebShellTabInput): WebShellTab[] {
    const byId = new Map(input.sessions.map(session => [session.id, session]));
    const untitled = String(input.untitledTitle || '').trim() || 'New session';
    const topicOf = (session: { id: string; title?: string }): string => {
        const title = String(session.title || '').trim();
        return title && title !== session.id ? title : '';
    };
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
                    title: input.titleOf?.(id) || untitled,
                    projectId: input.activeProjectId || 'workspace',
                    active: true
                });
            }
            continue;
        }
        tabs.push({
            id,
            title: topicOf(session) || input.titleOf?.(id) || untitled,
            projectId: session.projectId,
            active: id === input.activeId
        });
    }
    return tabs;
}
