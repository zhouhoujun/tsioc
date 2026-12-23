import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { firstValueFrom } from 'rxjs';
import { AgentWebSessionCatalogService } from '../web-console/session-catalog';
import { AgentWebTeamsService } from '../web-console/teams-data';
import { AgentWebWorkspaceService } from '../web-console/workspace-service';
import { AGENT_WEB_ROUTES } from '../web/routes';

@Suite('web routes and shared session catalog')
export class WebRoutesTest {
    @Test('lazy-loads Home, Settings and Session pages')
    checkRouteTable() {
        const byPath = new Map(AGENT_WEB_ROUTES.map(route => [route.path, route]));
        for (const path of ['', 'home', 'settings', 'teams', 'server/:projectId/session/:sessionId']) {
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

    @Test('maps attention fields and reads approvals plus message search')
    async attentionAndSearch() {
        const originalFetch = globalThis.fetch;
        const calls: string[] = [];
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            calls.push(body.method);
            const result = body.method === 'session.list'
                ? [{ id: 'blocked', title: 'Blocked', projectKey: 'workspace:/a', threadStatus: 'blocked', pinned: true, lastActiveAt: 2 }]
                : body.method === 'approval.list'
                    ? { requests: [{ id: 'a1', sessionId: 'blocked', toolName: 'terminal', summary: 'run ls' }, { id: 'a2', sessionId: 'other' }] }
                    : [{ sessionId: 'blocked', workspace: 'workspace:/a', snippet: 'needle', count: 2, updatedAt: 3 }];
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        try {
            const catalog = new AgentWebSessionCatalogService({ baseUrl: 'http://localhost:3100' });
            const sessions = await catalog.list();
            expect(sessions[0].status).toEqual('blocked');
            expect(sessions[0].pinned).toEqual(true);
            expect(await catalog.pendingApprovalCount()).toEqual(2);
            const approvals = await catalog.pendingApprovals();
            expect(approvals[0]).toEqual({ id: 'a1', sessionId: 'blocked', toolName: 'terminal', summary: 'run ls' });
            const matches = await catalog.search('needle');
            expect(matches[0].sessionId).toEqual('blocked');
            expect(matches[0].projectId).toEqual('workspace:/a');
            expect(calls).toEqual(['session.list', 'approval.list', 'approval.list', 'session.search']);
        } finally {
            globalThis.fetch = originalFetch;
        }
    }

    @Test('requests and maps archived sessions when asked')
    async archivedSessions() {
        const originalFetch = globalThis.fetch;
        let params: any;
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            params = body.params;
            return new Response(JSON.stringify({
                jsonrpc: '2.0',
                id: body.id,
                result: [{ id: 'old', title: 'Old', projectKey: 'workspace:/a', archived: true, threadStatus: 'completed', lastActiveAt: 1 }]
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        try {
            const catalog = new AgentWebSessionCatalogService({ baseUrl: 'http://localhost:3100' });
            const sessions = await catalog.list({ includeArchived: true });
            expect(params).toEqual({ includeArchived: true });
            expect(sessions[0].archived).toEqual(true);
        } finally {
            globalThis.fetch = originalFetch;
        }
    }

    @Test('pins and archives sessions through the gateway')
    async pinsAndArchives() {
        const originalFetch = globalThis.fetch;
        const calls: any[] = [];
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            calls.push([body.method, body.params]);
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { updated: true } }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });
        }) as any;
        try {
            const catalog = new AgentWebSessionCatalogService({ baseUrl: 'http://localhost:3100' });
            await catalog.setTitle('chat-1', 'Renamed');
            await catalog.setPinned('chat-1', true);
            await catalog.setArchived('chat-1', true);
            expect(calls).toEqual([
                ['session.set_title', { sessionId: 'chat-1', title: 'Renamed' }],
                ['session.set_pinned', { sessionId: 'chat-1', pinned: true }],
                ['session.set_archived', { sessionId: 'chat-1', archived: true }]
            ]);
        } finally {
            globalThis.fetch = originalFetch;
        }
    }

    @Test('exports a session transcript through the gateway')
    async exportSession() {
        const originalFetch = globalThis.fetch;
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            expect(body.method).toEqual('session.export');
            expect(body.params).toEqual({ sessionId: 'chat-1', format: 'jsonl' });
            return new Response(JSON.stringify({
                jsonrpc: '2.0',
                id: body.id,
                result: { fileName: 'agent-session-chat-1.jsonl', content: '{"type":"session"}\n', contentType: 'application/x-ndjson' }
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        try {
            const catalog = new AgentWebSessionCatalogService({ baseUrl: 'http://localhost:3100' });
            const exported = await catalog.exportSession('chat-1', 'jsonl');
            expect(exported.fileName).toEqual('agent-session-chat-1.jsonl');
            expect(exported.content).toEqual('{"type":"session"}\n');
        } finally {
            globalThis.fetch = originalFetch;
        }
    }

    @Test('lists cross-session messages through the shared teams service')
    async listsCrossSessionMessages() {
        const originalFetch = globalThis.fetch;
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            expect(body.method).toEqual('session.message.list');
            return new Response(JSON.stringify({
                jsonrpc: '2.0',
                id: body.id,
                result: {
                    messages: [
                        { messageId: 'm1', sessionId: 'chat-1', fromSessionId: 'chat-2', content: 'ping', createdAt: 1 }
                    ],
                    scannedSessions: 2
                }
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        try {
            const teams = new AgentWebTeamsService({ baseUrl: 'http://localhost:3100' });
            const messages = await teams.list(100);
            expect(messages).toEqual([
                { messageId: 'm1', sessionId: 'chat-1', fromSessionId: 'chat-2', content: 'ping', createdAt: 1 }
            ]);
        } finally {
            globalThis.fetch = originalFetch;
        }
    }

    @Test('exposes catalog and workspace RPC results as cold Observable data sources')
    async observableServices() {
        const originalFetch = globalThis.fetch;
        const calls: string[] = [];
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            calls.push(body.method);
            const result = body.method === 'session.list'
                ? [{ id: 's1', title: 'One', projectKey: 'workspace:/a', lastActiveAt: 1 }]
                : body.method === 'approval.list'
                    ? { requests: [{ id: 'a1', sessionId: 's1', toolName: 'terminal', summary: 'run' }] }
                    : body.method === 'workspace.info'
                        ? { workspace: '/a', git: { available: true, branch: 'main', modified: 2 }, metadata: { name: 'Acme' } }
                        : { name: 'Acme', color: '#112233' };
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });
        }) as any;
        try {
            const catalog = new AgentWebSessionCatalogService({ baseUrl: 'http://localhost:3100' });
            const list$ = catalog.list$();
            const approvals$ = catalog.pendingApprovals$();
            expect(calls).toEqual([]);
            const sessions = await firstValueFrom(list$);
            expect(sessions.map(item => item.id)).toEqual(['s1']);
            const approvals = await firstValueFrom(approvals$);
            expect(approvals).toEqual([{ id: 'a1', sessionId: 's1', toolName: 'terminal', summary: 'run' }]);

            const workspace = new AgentWebWorkspaceService({ baseUrl: 'http://localhost:3100' });
            const info = await firstValueFrom(workspace.info$('/a'));
            expect(info).toEqual({ workspace: '/a', git: { available: true, branch: 'main', modified: 2 }, metadata: { name: 'Acme' } });
            const metadata = await firstValueFrom(workspace.projectMetadata$('/a'));
            expect(metadata).toEqual({ name: 'Acme', color: '#112233' });
            expect(calls).toEqual(['session.list', 'approval.list', 'workspace.info', 'workspace.project.get']);
        } finally {
            globalThis.fetch = originalFetch;
        }
    }
}
