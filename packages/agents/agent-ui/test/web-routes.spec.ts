import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentWebSessionCatalogService } from '../web-console/session-catalog';
import { AGENT_WEB_ROUTES } from '../web/routes';

@Suite('web routes and shared session catalog')
export class WebRoutesTest {
    @Test('lazy-loads Home, Settings and Session pages')
    checkRouteTable() {
        const byPath = new Map(AGENT_WEB_ROUTES.map(route => [route.path, route]));
        for (const path of ['', 'home', 'settings', 'server/:projectId/session/:sessionId']) {
            expect(byPath.has(path)).toEqual(true);
            expect(typeof byPath.get(path)?.loadComponent).toEqual('function');
            expect(byPath.get(path)?.component).toBeUndefined();
        }
    }

    @Test('lists sessions newest-first and builds the canonical session route')
    async listsAndRoutes() {
        const originalFetch = globalThis.fetch;
        const calls: string[] = [];
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            calls.push(body.method);
            return new Response(JSON.stringify({
                jsonrpc: '2.0',
                id: body.id,
                result: [
                    { id: 'old', title: 'Old', projectKey: 'workspace:/a', lastActiveAt: 1 },
                    { id: 'new', title: 'New', projectKey: 'workspace:/a', lastActiveAt: 2 }
                ]
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        try {
            const catalog = new AgentWebSessionCatalogService({ baseUrl: 'http://localhost:3100' });
            const sessions = await catalog.list();
            expect(sessions.map(item => item.id)).toEqual(['new', 'old']);
            expect(calls).toEqual(['session.list']);
            const route = catalog.route('workspace:/a', 'new');
            expect(route.startsWith('/server/')).toEqual(true);
            expect(route.endsWith('/session/new')).toEqual(true);
        } finally {
            globalThis.fetch = originalFetch;
        }
    }

    @Test('creates a session through the shared catalog service')
    async createsSession() {
        const originalFetch = globalThis.fetch;
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            return new Response(JSON.stringify({
                jsonrpc: '2.0',
                id: body.id,
                result: { sessionId: 'chat-new', projectKey: 'workspace:/a' }
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        try {
            const catalog = new AgentWebSessionCatalogService({ baseUrl: 'http://localhost:3100' });
            const created = await catalog.create();
            expect(created?.id).toEqual('chat-new');
            expect(created?.projectId).toEqual('workspace:/a');
        } finally {
            globalThis.fetch = originalFetch;
        }
    }
}
