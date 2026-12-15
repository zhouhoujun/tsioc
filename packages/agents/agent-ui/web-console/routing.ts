import type { Router, Routes } from '@tsdi/components/router';
import { resolveAgentWebSessionProjectId } from './session-project';

/**
 * Browser session routes: `/server/:projectId/session/:sessionId`.
 *
 * Each tab is a route so refresh, share and browser back/forward land on the
 * same session. Project ids may contain slashes/colons (`workspace:/path`), so
 * both segments are percent-encoded.
 */
export interface AgentWebConsoleRoute {
    projectId: string;
    sessionId: string;
}

export interface AgentWebRouteSession {
    id?: string;
    projectId?: string;
    projectKey?: string;
    workspace?: string;
}

export interface AgentWebRouteState {
    sessionId: string;
    sessions?: AgentWebRouteSession[];
    sessionTabsAction?: { select?(sessionId: string): void };
}

const SESSION_ROUTE = /^\/server\/([^/]+)\/session\/([^/]+)\/?$/;

/** URL-safe, unpadded UTF-8 base64 (same contract as opencode's server key). */
function encodeProjectSegment(value: string): string {
    const bytes = new TextEncoder().encode(value);
    const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join('');
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function decodeProjectSegment(segment: string): string | null {
    try {
        const binary = atob(segment.replace(/-/g, '+').replace(/_/g, '/'));
        const value = new TextDecoder().decode(Uint8Array.from(binary, character => character.charCodeAt(0)));
        // Reject non-canonical segments so one project has exactly one URL.
        return encodeProjectSegment(value) === segment ? value : null;
    } catch {
        return null;
    }
}

export function parseAgentConsoleRoute(pathname: string | null | undefined): AgentWebConsoleRoute | null {
    const match = SESSION_ROUTE.exec(String(pathname || ''));
    if (!match) {
        return null;
    }
    const projectId = decodeProjectSegment(match[1]);
    if (projectId == null) {
        return null;
    }
    try {
        return { projectId, sessionId: decodeURIComponent(match[2]) };
    } catch {
        return null;
    }
}

export function buildAgentConsoleRoute(projectId: string | null | undefined, sessionId: string): string {
    const project = String(projectId || '').trim() || 'workspace';
    return `/server/${encodeProjectSegment(project)}/session/${encodeURIComponent(String(sessionId || ''))}`;
}

/** Routes mounted into the shared `Router` by the web console. */
export const AGENT_CONSOLE_WEB_ROUTES: Routes = [
    { path: 'server/:projectId/session/:sessionId', data: { surface: 'session', reuseParams: ['sessionId'] } },
    { path: '', data: { surface: 'home' } }
];

export function resolveAgentConsoleProjectId(
    state: Pick<AgentWebRouteState, 'sessions'>,
    sessionId: string
): string {
    const session = (state.sessions || []).find(item => String(item?.id || '') === String(sessionId || ''));
    if (!session) {
        return '';
    }
    return resolveAgentWebSessionProjectId(session, '');
}

export interface AgentWebRouteHost {
    view: (Window & typeof globalThis) | null | undefined;
    state: AgentWebRouteState;
    effect: { run(fn: Function): unknown };
    /** Shared app router (`@tsdi/components/router`). */
    router: Router;
    /** Used until the session list has project metadata (new/empty session). */
    fallbackProjectId?: string;
    openSession?: (sessionId: string) => void;
}

/**
 * Keep the app router, `location` and the active tab in sync.
 *
 * The router owns matching and navigation; the host mirrors its URL into
 * browser history (replace for the first sync/project refinements, push for a
 * real tab change) and routes browser back/forward through `navigateByUrl`.
 */
export function bindAgentConsoleRoute(host: AgentWebRouteHost): () => void {
    const view = host.view;
    const router = host.router;
    if (!view?.history || !view.location || !router) {
        return () => undefined;
    }
    let first = true;
    let lastSessionId = '';
    let replaceNext = false;
    const sync = (): void => {
        const sessionId = String(host.state.sessionId || '');
        if (!sessionId) {
            return;
        }
        const projectId = resolveAgentConsoleProjectId(host.state, sessionId) || host.fallbackProjectId;
        const path = buildAgentConsoleRoute(projectId, sessionId);
        if (path === router.url) {
            lastSessionId = sessionId;
            first = false;
            return;
        }
        replaceNext = first || lastSessionId === sessionId;
        void router.navigateByUrl(path, { replaceUrl: replaceNext });
        lastSessionId = sessionId;
        first = false;
    };
    host.effect.run(sync);

    const subscription = router.events.subscribe(event => {
        if (event?.type !== 'NavigationEnd') {
            return;
        }
        const sessionId = String(router.params['sessionId'] || '');
        const path = event.url || view.location.pathname;
        if (path !== view.location.pathname) {
            if (replaceNext) {
                view.history.replaceState({ sessionId }, '', path);
            } else {
                view.history.pushState({ sessionId }, '', path);
            }
        }
        replaceNext = false;
        if (!sessionId || sessionId === host.state.sessionId) {
            return;
        }
        const select = host.state.sessionTabsAction?.select;
        if (select) {
            select(sessionId);
        } else {
            host.openSession?.(sessionId);
        }
    });

    const onPopState = (): void => {
        void router.navigateByUrl(view.location.pathname);
    };
    view.addEventListener?.('popstate', onPopState);
    return () => {
        subscription.unsubscribe();
        view.removeEventListener?.('popstate', onPopState);
    };
}
