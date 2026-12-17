import expect = require('expect');
import { Suite, Test, Before, After } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import { Router } from '@tsdi/components/router';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { AgentConsoleComponent } from '../src';
import { AgentWebSessionCatalogService } from '../web-console/session-catalog';

/**
 * The routed session page owns only its `.agent-web-console-host` container.
 * Navigating Home destroys that page while its async mount may still be in
 * flight; the next session page must receive a live console in its own
 * container instead of the stale one mounted into the detached page.
 */
@Suite('web console host remount')
export class WebConsoleHostRemountTest {
    dom!: JSDOM;
    router!: Router;
    previousDocument: any;
    previousWindow: any;
    previousFetch: any;

    @Before()
    init() {
        this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost:3100/home' });
        this.previousDocument = (globalThis as any).document;
        this.previousWindow = (globalThis as any).window;
        this.previousFetch = (globalThis as any).fetch;
        (globalThis as any).document = this.dom.window.document;
        (globalThis as any).window = this.dom.window;
        (this.dom.window as any).process = {
            env: {}, cwd: () => '/', platform: 'browser', version: '', versions: {},
            nextTick: (fn: any) => setTimeout(fn, 0), on: () => undefined, argv: []
        };
        const nativeFetch = this.previousFetch || (globalThis as any).fetch;
        (globalThis as any).fetch = (async (url: string, init?: any) => {
            if (!String(url).includes('/rpc') && !String(url).includes('/api/events')) return nativeFetch(url, init);
            if (String(url).includes('/api/events')) {
                return new Response('event: connected\ndata: {}\n\n', { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
            }
            // Echo the requested session so a switch to another id is observable.
            let requested = 's1';
            try {
                requested = JSON.parse(String(init?.body || '{}'))?.params?.sessionId || 's1';
            } catch {
                requested = 's1';
            }
            return new Response(JSON.stringify({
                jsonrpc: '2.0', id: 1,
                result: { sessionId: requested, id: requested, messages: [], sections: [], items: [], todos: [], steps: [] }
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
    }

    @After()
    clean() {
        (globalThis as any).document = this.previousDocument;
        (globalThis as any).window = this.previousWindow;
        (globalThis as any).fetch = this.previousFetch;
    }

    private navigations: string[] = [];

    private host(): AgentWebConsoleHostService {
        const config: any = { baseUrl: 'http://localhost:3100', workspace: '/ws' };
        // Record navigations instead of exercising the router's matching table:
        // this test owns the shell-side sync, not Router internals.
        this.navigations = [];
        this.router = {
            url: '/server/ws/session/s1',
            navigateByUrl: async (url: string) => {
                this.navigations.push(url);
                (this.router as any).url = url;
                return true;
            }
        } as any;
        return new AgentWebConsoleHostService(config, new AgentWebSessionCatalogService(config), this.router);
    }

    private container(): HTMLElement {
        const element = this.dom.window.document.createElement('div');
        this.dom.window.document.body.appendChild(element);
        return element;
    }

    @Test('workspace drawer stays mounted after close and consumes pending targets once')
    async workspaceDrawerMountState() {
        const host = this.host();
        expect(host.workspaceFilesMounted).toEqual(false);
        host.toggleWorkspaceFiles();
        expect([host.filesOpen, host.workspaceFilesMounted]).toEqual([true, true]);
        host.toggleWorkspaceFiles();
        expect([host.filesOpen, host.workspaceFilesMounted]).toEqual([false, true]);
        host.openWorkspaceFile('src/a.ts', 3);
        expect([host.filesOpen, host.workspaceFilesMounted, host.pendingFile, host.pendingFileLine])
            .toEqual([true, true, 'src/a.ts', 3]);
        const opened: Array<{ path: string; line: number }> = [];
        host.fileOpenHandler = (path, line) => opened.push({ path, line: line || 0 });
        host.openWorkspaceFile('src/b.ts', 7);
        expect(opened).toEqual([{ path: 'src/b.ts', line: 7 }]);
        expect([host.pendingFile, host.pendingFileLine]).toEqual(['', 0]);
    }

    @Test('a direct session switch (e.g. /sessions, /resume) updates the shell route')
    async directSwitchUpdatesRoute() {
        const host = this.host();
        const container = this.container();
        const mounted = await host.mount(container, { sessionId: 's1' });
        try {
            const ref = (mounted as any).ctx.runners.getRef(AgentConsoleComponent);
            expect(!!ref).toEqual(true);
            await ref.instance.openSession('s2');
            expect(mounted.state.sessionId).toEqual('s2');
            expect(this.navigations.some(url => url.includes('/session/s2'))).toEqual(true);
        } finally {
            await host.dispose();
        }
    }

    @Test('a fork keeps the routed project segment before the session list refreshes')
    async forkKeepsProjectRoute() {
        const host = this.host();
        const encoded = Buffer.from('/tmp/ws', 'utf8').toString('base64')
            .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        (this.router as any).url = `/server/${encoded}/session/p1`;
        const container = this.container();
        const mounted = await host.mount(container, { sessionId: 'p1' });
        try {
            const state = mounted.state as any;
            // Forks open with a new id; `state.sessions` has not refreshed yet.
            this.navigations = [];
            state.sessions = [];
            state.sessionId = 'fork-1';
            await Promise.resolve();
            expect(this.navigations).toContain(`/server/${encoded}/session/fork-1`);
        } finally {
            await host.dispose();
        }
    }

    @Test('a workspace switch updates the routed project and publishes the new path')
    async workspaceSwitchUpdatesRoute() {
        const host = this.host();
        const container = this.container();
        const mounted = await host.mount(container, { sessionId: 's1', workspace: '/ws' });
        try {
            const state = mounted.state as any;
            state.sessions = [{ id: 's1', workspace: '/ws', projectKey: 'workspace:/ws' }];
            const seen: string[] = [];
            const unsubscribe = host.subscribeWorkspace(workspace => seen.push(workspace));
            this.navigations = [];
            state.workspace = '/ws/next';
            const encoded = Buffer.from('workspace:/ws/next', 'utf8').toString('base64')
                .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
            expect(this.navigations).toContain(`/server/${encoded}/session/s1`);
            expect(state.sessions).toEqual([{ id: 's1', workspace: '/ws/next', projectKey: 'workspace:/ws/next' }]);
            expect(seen[seen.length - 1]).toEqual('/ws/next');
            unsubscribe();
        } finally {
            await host.dispose();
        }
    }

    @Test('a branch session listed with a thread key routes under its workspace project')
    async branchRoutesUnderWorkspaceProject() {
        const host = this.host();
        const encoded = Buffer.from('workspace:/tmp/ws', 'utf8').toString('base64')
            .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        (this.router as any).url = `/server/x/session/p1`;
        const container = this.container();
        const mounted = await host.mount(container, { sessionId: 'p1' });
        try {
            const state = mounted.state as any;
            this.navigations = [];
            state.sessions = [{ id: 'fork-2', projectKey: 'thread:p1', workspace: '/tmp/ws' }];
            state.sessionId = 'fork-2';
            await Promise.resolve();
            expect(this.navigations).toContain(`/server/${encoded}/session/fork-2`);
        } finally {
            await host.dispose();
        }
    }

    @Test('closing the settings page leaves the /settings route for the session')
    async settingsCloseNavigates() {
        const host = this.host();
        (this.router as any).url = '/settings';
        const container = this.container();
        const mounted = await host.mount(container, { sessionId: 's1', settings: true });
        try {
            const state = mounted.state as any;
            expect(state.settingsPageOpen).toEqual(true);
            expect(typeof state.settingsPageCloseAction).toEqual('function');
            await state.settingsPageCloseAction();
            expect(state.settingsPageOpen).toEqual(false);
            expect(this.navigations.some(url => url.includes('/session/s1'))).toEqual(true);
            expect(String((this.router as any).url).includes('/session/s1')).toEqual(true);
        } finally {
            await host.dispose();
        }
    }

    @Test('closing the settings page on a session route keeps the current URL')
    async settingsCloseStaysOnSessionRoute() {
        const host = this.host();
        const container = this.container();
        const mounted = await host.mount(container, { sessionId: 's1' });
        try {
            const ref = (mounted as any).ctx.runners.getRef(AgentConsoleComponent);
            await ref.instance.openSettingsPage();
            const state = mounted.state as any;
            expect(state.settingsPageOpen).toEqual(true);
            // Opening the page from the session route does not change the URL,
            // so closing it must not navigate either (that would remount and
            // drop the composer draft).
            this.navigations = [];
            await state.settingsPageCloseAction();
            expect(state.settingsPageOpen).toEqual(false);
            expect(this.navigations).toEqual([]);
        } finally {
            await host.dispose();
        }
    }

    @Test('mounting the settings page does not navigate away from it')
    async settingsPageStays() {
        const host = this.host();
        (this.router as any).url = '/settings';
        const container = this.container();
        const mounted = await host.mount(container, { sessionId: 's1' });
        try {
            // The console creates/loads a session on mount and may switch again
            // later; the route watch must not turn either into a navigation away
            // from /settings.
            const ref = (mounted as any).ctx.runners.getRef(AgentConsoleComponent);
            await ref.instance.openSession('s2');
            await new Promise(resolve => setTimeout(resolve, 50));
            expect(this.navigations).toEqual([]);
            expect((this.router as any).url).toEqual('/settings');
        } finally {
            await host.dispose();
        }
    }

    @Test('mounts the next session page after an in-flight mount was disposed')
    async remountAfterInFlightDispose() {
        const host = this.host();
        const previousContainer = this.container();
        const pending = host.mount(previousContainer, { sessionId: 's1' });
        await host.dispose();
        await pending;
        expect(host.state).toBeUndefined();

        const nextContainer = this.container();
        const mounted = await host.mount(nextContainer, { sessionId: 's2' });
        expect(nextContainer.children.length).toBeGreaterThan(0);
        expect(mounted.state.sessionId).toBe('s2');
        expect(host.state?.sessionId).toBe('s2');
        await host.dispose();
    }
}
