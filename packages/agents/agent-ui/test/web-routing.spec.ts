import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import { Router } from '@tsdi/components/router';
import {
    AGENT_CONSOLE_WEB_ROUTES,
    bindAgentConsoleRoute,
    buildAgentConsoleRoute,
    parseAgentConsoleRoute,
    resolveAgentConsoleProjectId
} from '../web-console/routing';

async function settle(): Promise<void> {
    for (let index = 0; index < 32; index++) await Promise.resolve();
    await new Promise(resolve => setTimeout(resolve, 0));
}

@Suite('web console session routes')
export class WebConsoleRoutingTest {
    @Test('round-trips project keys through a URL-safe base64 segment')
    async roundTripsProjectKey() {
        const path = buildAgentConsoleRoute('workspace:/tmp/audit ws', 'chat-1');
        expect(path.startsWith('/server/')).toEqual(true);
        expect(path).toContain('/session/chat-1');
        expect(parseAgentConsoleRoute(path)).toEqual({
            projectId: 'workspace:/tmp/audit ws',
            sessionId: 'chat-1'
        });
        // No raw slashes/colons from the project key leak into the path.
        expect(path.split('/').length).toEqual(5);
    }

    @Test('rejects malformed or non-canonical route segments')
    async rejectsMalformedRoutes() {
        expect(parseAgentConsoleRoute('/')).toEqual(null);
        expect(parseAgentConsoleRoute('/server/x/session/y/extra')).toEqual(null);
        expect(parseAgentConsoleRoute('/server/%%%/session/chat-1')).toEqual(null);
    }

    @Test('resolves the project segment from the session list')
    async resolvesProjectId() {
        expect(resolveAgentConsoleProjectId({
            sessions: [{ id: 'chat-1', projectId: 'project-a' }]
        }, 'chat-1')).toEqual('project-a');
        expect(resolveAgentConsoleProjectId({
            sessions: [{ id: 'chat-1', projectKey: 'workspace:/tmp/a' }]
        }, 'chat-1')).toEqual('workspace:/tmp/a');
        // Branch/side sessions use a thread grouping key but belong to the
        // origin workspace project, not to a project named `thread:…`.
        expect(resolveAgentConsoleProjectId({
            sessions: [{ id: 'branch-1', projectKey: 'thread:chat-1', workspace: '/tmp/a' }]
        }, 'branch-1')).toEqual('workspace:/tmp/a');
        expect(resolveAgentConsoleProjectId({ sessions: [] }, 'missing')).toEqual('');
    }

    @Test('binds tab changes to the router/history and restores tabs from popstate')
    async bindsHistoryAndPopstate() {
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost/' });
        const view = dom.window as any;
        const runs: Array<() => void> = [];
        const selected: string[] = [];
        const state: any = {
            sessionId: 'chat-1',
            sessions: [{ id: 'chat-1', projectKey: 'workspace:/tmp/a' }],
            sessionTabsAction: { select: (id: string) => selected.push(id) }
        };
        const router = new Router(AGENT_CONSOLE_WEB_ROUTES, '/');
        const dispose = bindAgentConsoleRoute({
            view,
            state,
            router,
            effect: { run: (fn: Function) => { runs.push(fn as () => void); fn(); } },
            fallbackProjectId: 'workspace:/tmp/a'
        });
        try {
            await settle();
            expect(parseAgentConsoleRoute(view.location.pathname)?.sessionId).toEqual('chat-1');
            expect(view.history.length).toEqual(1);

            // Project metadata arriving later replaces (does not duplicate) the entry.
            state.sessions = [{ id: 'chat-1', projectId: 'project-a' }];
            runs[0]();
            await settle();
            expect(view.history.length).toEqual(1);
            expect(parseAgentConsoleRoute(view.location.pathname)?.projectId).toEqual('project-a');
            expect(parseAgentConsoleRoute(`/server/${router.params['projectId']}/session/x`)?.projectId).toEqual('project-a');

            // A real tab change pushes a new entry.
            state.sessionId = 'chat-2';
            state.sessions = [...state.sessions, { id: 'chat-2', projectId: 'project-a' }];
            runs[0]();
            await settle();
            expect(view.history.length).toEqual(2);
            expect(parseAgentConsoleRoute(view.location.pathname)?.sessionId).toEqual('chat-2');

            // Back/forward opens the routed tab through the router.
            view.history.pushState({}, '', buildAgentConsoleRoute('project-a', 'chat-1'));
            view.dispatchEvent(new view.Event('popstate'));
            await settle();
            expect(selected).toEqual(['chat-1']);
        } finally {
            dispose();
            dom.window.close();
        }
    }
}
