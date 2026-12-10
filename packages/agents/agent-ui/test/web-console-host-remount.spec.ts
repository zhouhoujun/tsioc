import expect = require('expect');
import { Suite, Test, Before, After } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import { Router } from '@tsdi/components/router';
import { AgentWebConsoleHostService } from '../web-console/console-host';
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
            return new Response(JSON.stringify({
                jsonrpc: '2.0', id: 1,
                result: { sessionId: 's1', id: 's1', messages: [], sections: [], items: [], todos: [], steps: [] }
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
    }

    @After()
    clean() {
        (globalThis as any).document = this.previousDocument;
        (globalThis as any).window = this.previousWindow;
        (globalThis as any).fetch = this.previousFetch;
    }

    private host(): AgentWebConsoleHostService {
        const config: any = { baseUrl: 'http://localhost:3100', workspace: '/ws' };
        return new AgentWebConsoleHostService(config, new AgentWebSessionCatalogService(config), new Router([]));
    }

    private container(): HTMLElement {
        const element = this.dom.window.document.createElement('div');
        this.dom.window.document.body.appendChild(element);
        return element;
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
