import { InMemoryCommandExecutionControl } from "@tsdi/agent";
import expect = require('expect');
import { Suite, Test, Before, After } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import * as fs from 'fs';
import * as path from 'path';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { AgentModule, AgentRuntime, AGENT_CONSOLE_APP_RPC, AGENT_OPTIONS, defaultAgentOptions } from '@tsdi/agent';
import {
    AgentConsoleComponent,
    AgentConsoleComposerMetaComponent,
    AgentConsoleInputPanelComponent,
    AgentConsoleRemoteEventBridge,
    AgentConsoleSessionState,
    AgentUiModule,
    HttpAgentConsoleAppRpc
} from '../src';
import { mountAgentWebConsole, registerAgentWebConsolePwa, requestWebPairing } from '../web-console';
import { AgentWebConsoleChromeComponent } from '../web-console/chrome';
import { AgentConsoleRemoteRuntime } from '../web-console/remote-runtime';
import * as legacyWebEntry from '../web';

@Component({
    selector: 'modal-keys-test-host',
    imports: [AgentWebConsoleChromeComponent],
    template: `<agent-web-console-chrome :document="document" :state="state" :mount="mount"></agent-web-console-chrome>`
})
class ModalKeysTestHost {
    document!: Document;
    mount!: HTMLElement;
    state: any;
}

async function mountModalKeys(ctx: ApplicationContext, doc: Document, state: any): Promise<() => void> {
    const ref = ctx.get(ComponentFactory).create(ModalKeysTestHost, { injector: ctx }) as ComponentRef<ModalKeysTestHost>;
    const host = ref.instance as any;
    host.document = doc;
    host.mount = doc.body;
    host.state = state;
    await ref.render();
    return () => { (ref as any).destroy?.(); };
}

@Suite('Agent web console entry')
export class AgentWebConsoleTest {
    ctx!: ApplicationContext;
    dom!: JSDOM;

    @Before()
    async init() {
        this.dom = new JSDOM('<!DOCTYPE html><html><body><div id="agent-console"></div></body></html>', {
            runScripts: 'dangerously',
            resources: 'usable',
            url: 'http://localhost:3100/'
        });
        (this.dom.window as any).process = {
            env: {},
            cwd: () => '/',
            platform: 'browser',
            version: '',
            versions: {},
            nextTick: (fn: () => void) => setTimeout(fn, 0),
            on: () => undefined,
            argv: []
        };
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: DOCUMENT, useValue: this.dom.window.document },
                {
                    provide: AGENT_CONSOLE_APP_RPC,
                    useValue: new HttpAgentConsoleAppRpc({
                        baseUrl: 'http://localhost:3100',
                        fetchImpl: (async () => {
                            return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { sessionId: 'w1' } }), { status: 200 });
                        }) as any
                    })
                },
                {
                    provide: AGENT_OPTIONS,
                    useValue: {
                        ...defaultAgentOptions,
                        ui: { ...defaultAgentOptions.ui, title: 'Web Test' },
                        bootstrapTurn: { sessionId: 'w1' }
                    }
                }
            ]
        });
    }

    @After()
    async clean() {
        await this.ctx?.close();
        if (global.gc) global.gc();
    }

    @Test('the browser /pair asks the gateway for a fresh one-time link')
    async webPairing() {
        const calls: any[] = [];
        const fetchImpl = (async (url: string, init: any) => {
            calls.push({ url, method: init?.method, headers: init?.headers });
            return new Response(JSON.stringify({
                urls: ['http://127.0.0.1:3100/?pair=abc', 'http://192.168.1.9:3100/?pair=abc'],
                code: 'abc',
                expiresAt: Date.now() + 5 * 60_000
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        const result = await requestWebPairing('http://127.0.0.1:3100/', 'secret', fetchImpl);
        expect(result?.urls).toEqual(['http://127.0.0.1:3100/?pair=abc', 'http://192.168.1.9:3100/?pair=abc']);
        expect(result?.code).toEqual('abc');
        expect(calls[0].url).toEqual('http://127.0.0.1:3100/api/pair/create');
        expect(calls[0].method).toEqual('POST');
        expect(calls[0].headers.Authorization).toEqual('Bearer secret');

        const denied = await requestWebPairing('http://127.0.0.1:3100', 'secret', (async () => new Response('{}', { status: 401 })) as any);
        expect(denied).toEqual(null);
        const empty = await requestWebPairing('http://127.0.0.1:3100', 'secret', (async () => new Response(JSON.stringify({ urls: [] }), { status: 200 })) as any);
        expect(empty).toEqual(null);
        const broken = await requestWebPairing('http://127.0.0.1:3100', 'secret', (async () => { throw new Error('offline'); }) as any);
        expect(broken).toEqual(null);
    }

    @Test('mountAgentWebConsole throws without a baseUrl')
    async mountRequiresBaseUrl() {
        let thrown: any = null;
        try {
            await mountAgentWebConsole({});
        } catch (error) {
            thrown = error;
        }
        expect(thrown).toBeTruthy();
        expect(thrown.message).toContain('baseUrl');
    }

    @Test('keeps the legacy web entry compatible')
    legacyWebEntryCompatibility() {
        expect(legacyWebEntry.mountAgentWebConsole).toBe(mountAgentWebConsole);
        expect(legacyWebEntry.registerAgentWebConsolePwa).toBe(registerAgentWebConsolePwa);
    }

    @Test('registers the mobile PWA service worker and supports opt-out')
    async registersPwa() {
        const calls: any[] = [];
        const host = {
            serviceWorker: {
                register: async (url: string, options: any) => {
                    calls.push({ url, options });
                    return { scope: options.scope };
                }
            }
        };
        const registration = await registerAgentWebConsolePwa({}, host);
        expect(calls).toEqual([{ url: './sw.js', options: { scope: './' } }]);
        expect(registration.scope).toEqual('./');
        expect(await registerAgentWebConsolePwa({ pwa: false }, host)).toBeNull();
    }

    @Test('HttpAgentConsoleAppRpc exposes request and stream over fetch')
    async rpcClientShape() {
        const rpc = new HttpAgentConsoleAppRpc({
            baseUrl: 'http://localhost:3100',
            fetchImpl: (async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { ok: true } }), { status: 200 })) as any
        });
        const result = await rpc.request('app.ping');
        expect(result.ok).toEqual(true);
        expect(typeof rpc.stream).toEqual('function');
    }

    @Test('HttpAgentConsoleAppRpc forwards request correlation metadata')
    async rpcForwardsRequestMeta() {
        let body: any;
        const rpc = new HttpAgentConsoleAppRpc({ baseUrl: 'http://gateway', fetchImpl: async (_url, init) => {
            body = JSON.parse(String(init?.body));
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { ok: true } }), { status: 200 });
        } });
        await rpc.request('app.ping', {}, { requestId: 'req-1', sessionEpoch: 2 });
        expect(body.meta).toEqual({ requestId: 'req-1', sessionEpoch: 2 });
    }

    @Test('AgentConsoleRemoteEventBridge applies SSE records to state')
    async remoteBridgeAppliesEvents() {
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        state.configure({ sessionId: 'w1' });
        const events = [
            'event: turn_started\ndata: {"sessionId":"w1"}\n\n',
            'event: tool_invoked\ndata: {"sessionId":"w1","toolName":"echo"}\n\n'
        ];
        const fetchImpl = async () => {
            const stream = new ReadableStream<Uint8Array>({
                start(controller) {
                    for (const event of events) {
                        controller.enqueue(new TextEncoder().encode(event));
                    }
                    controller.close();
                }
            });
            return new Response(stream, { status: 200 });
        };
        const bridge = new AgentConsoleRemoteEventBridge(state, {
            baseUrl: 'http://localhost:3100',
            fetchImpl: fetchImpl as any,
            reconnectDelayMs: 100_000
        });
        const dispose = await bridge.subscribe('w1');
        dispose();
        expect(state.status).toEqual('running');
        expect(state.runningTools).toEqual(['echo']);
    }

    @Test('mounting does not wait for the long-lived SSE subscription')
    async mountDoesNotAwaitSse() {
        const doc = this.dom.window.document;
        const container = doc.createElement('div');
        doc.body.appendChild(container);
        const previousDocument = (globalThis as any).document;
        (globalThis as any).document = doc;
        const fetchImpl = (async (url: string) => {
            if (String(url).includes('/api/events')) {
                // A connected SSE stream never resolves its fetch promise.
                return new Promise<Response>(() => undefined);
            }
            return new Response(JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                result: { sessionId: 'w1', id: 'w1', messages: [], sections: [], items: [], todos: [], steps: [] }
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        let mounted: any;
        try {
            mounted = await Promise.race([
                mountAgentWebConsole({
                    baseUrl: 'http://localhost:3100',
                    sessionId: 'w1',
                    fetchImpl,
                    mount: container,
                    state,
                    pwa: false
                }),
                new Promise((_resolve, reject) => setTimeout(() => reject(new Error('mount blocked on the SSE stream')), 5000))
            ]);
            expect(container.children.length).toBeGreaterThan(0);
            expect(mounted.state).toBeTruthy();

            // Overlay anchoring must measure the visible composer, not the
            // hidden status `[renderregion="footer"]` slot; otherwise dialogs
            // and the `/` menu fall back to 96px and cover the input.
            const proto = this.dom.window.HTMLElement.prototype as any;
            const originalRect = proto.getBoundingClientRect;
            proto.getBoundingClientRect = function () {
                if (this?.classList?.contains?.('console-input-panel')) {
                    return {
                        height: 128, width: 800, top: 700, bottom: 828, left: 0, right: 800,
                        x: 0, y: 700, toJSON() { return this; }
                    };
                }
                return originalRect.call(this);
            };
            try {
                this.dom.window.dispatchEvent(new this.dom.window.Event('resize'));
                expect(container.style.getPropertyValue('--agent-web-footer-height')).toEqual('128px');
            } finally {
                proto.getBoundingClientRect = originalRect;
            }

            // The browser sizes detail/inspector windows from the viewport so
            // tool payloads are not clipped into the terminal's 6-line default.
            expect(Number(mounted.state.messageDetailVisibleLines)).toBeGreaterThanOrEqual(8);
        } finally {
            (globalThis as any).document = previousDocument;
            await mounted?.dispose?.();
        }
    }

    @Test('disposing a console aborts its long-lived SSE subscription')
    async disposeAbortsLongLivedSse() {
        const doc = this.dom.window.document;
        const container = doc.createElement('div');
        doc.body.appendChild(container);
        const previousDocument = (globalThis as any).document;
        (globalThis as any).document = doc;
        let streamSignal: AbortSignal | undefined;
        const fetchImpl = (async (url: string, init?: any) => {
            if (String(url).includes('/api/events')) {
                streamSignal = init?.signal;
                return new Response(new ReadableStream<Uint8Array>({ start() { /* stays open */ } }), {
                    status: 200,
                    headers: { 'Content-Type': 'text/event-stream' }
                });
            }
            return new Response(JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                result: { sessionId: 'w1', id: 'w1', messages: [], sections: [], items: [], todos: [], steps: [] }
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        let mounted: any;
        try {
            mounted = await mountAgentWebConsole({
                baseUrl: 'http://localhost:3100',
                sessionId: 'w1',
                fetchImpl,
                mount: container,
                state: new AgentConsoleSessionState(new InMemoryCommandExecutionControl()),
                pwa: false,
                reconnectDelayMs: 100_000
            });
            for (let i = 0; i < 50 && !streamSignal; i++) {
                await new Promise(resolve => setTimeout(resolve, 0));
            }
            expect(!!streamSignal).toEqual(true);
            expect(streamSignal?.aborted).toEqual(false);
            await mounted.dispose();
            mounted = null;
            expect(streamSignal?.aborted).toEqual(true);
        } finally {
            (globalThis as any).document = previousDocument;
            await mounted?.dispose?.();
        }
    }

    @Test('browser console boots with a gateway-only runtime (no TypeORM adapter)')
    async bootsRemoteRuntime() {
        const doc = this.dom.window.document;
        const container = doc.createElement('div');
        doc.body.appendChild(container);
        const previousDocument = (globalThis as any).document;
        (globalThis as any).document = doc;
        const fetchImpl = (async (url: string) => {
            if (String(url).includes('/api/events')) {
                return new Response('event: connected\ndata: {}\n\n', {
                    status: 200,
                    headers: { 'Content-Type': 'text/event-stream' }
                });
            }
            return new Response(JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                result: { sessionId: 'w1', id: 'w1', messages: [], sections: [], items: [], todos: [], steps: [] }
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        let mounted: any;
        try {
            mounted = await mountAgentWebConsole({
                baseUrl: 'http://localhost:3100',
                sessionId: 'w1',
                fetchImpl,
                mount: container,
                state: new AgentConsoleSessionState(new InMemoryCommandExecutionControl()),
                pwa: false,
                reconnectDelayMs: 100_000
            });
            expect(mounted.ctx.get(AgentRuntime)).toBeInstanceOf(AgentConsoleRemoteRuntime);
            expect(typeof mounted.state.attachAction).toEqual('function');
            expect(typeof mounted.state.interruptAction).toEqual('function');
            // Browser hosts render the compact composer meta, not the terminal rail.
            expect(mounted.state.webHost).toEqual(true);
        } finally {
            (globalThis as any).document = previousDocument;
            await mounted?.dispose?.();
        }
    }

    @Test('persisted console language wins over stale shell locale during bootstrap')
    async mountRestoresSharedLocale() {
        const doc = this.dom.window.document;
        const previousDocument = (globalThis as any).document;
        (globalThis as any).document = doc;
        const localeState = { locale: 'en' };
        const fetchImpl = (async (url: string, init: any) => {
            if (String(url).includes('/api/events')) {
                return new Response('event: connected\ndata: {}\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
            }
            const request = JSON.parse(String(init?.body || '{}'));
            const result = request.method === 'settings.store.get' && request.params?.name === 'settings.json'
                ? { language: 'zh-CN' }
                : { sessionId: 'w1', id: 'w1', messages: [], sections: [], items: [], todos: [], steps: [] };
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }), { status: 200 });
        }) as any;
        let mounted: any;
        try {
            mounted = await mountAgentWebConsole({ baseUrl: 'http://localhost:3100', sessionId: 'w1',
                fetchImpl, mount: doc.getElementById('agent-console'), localeState, pwa: false, reconnectDelayMs: 100_000 });
            expect(mounted.state.translator.currentLocale).toEqual('zh-CN');
            expect(localeState.locale).toEqual('zh-CN');
        } finally {
            await mounted?.dispose?.();
            (globalThis as any).document = previousDocument;
        }
    }

    @Test('mounting restores a persisted model profile without failing')    async mountAppliesPersistedModelProfile() {
        const doc = this.dom.window.document;
        const container = doc.createElement('div');
        doc.body.appendChild(container);
        const previousDocument = (globalThis as any).document;
        (globalThis as any).document = doc;
        const fetchImpl = (async (url: string, init: any) => {
            if (String(url).includes('/api/events')) {
                return new Response('event: connected\ndata: {}\n\n', {
                    status: 200,
                    headers: { 'Content-Type': 'text/event-stream' }
                });
            }
            let method = '';
            try {
                method = JSON.parse(String(init?.body || '{}')).method || '';
            } catch {
                method = '';
            }
            const result = method === 'settings.store.get'
                ? { modelProfile: 'openai/fake-web-model' }
                : { sessionId: 'w1', id: 'w1', messages: [], sections: [], items: [], todos: [], steps: [] };
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });
        }) as any;
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        let mounted: any;
        try {
            mounted = await mountAgentWebConsole({
                baseUrl: 'http://localhost:3100',
                sessionId: 'w1',
                fetchImpl,
                mount: container,
                state,
                pwa: false,
                reconnectDelayMs: 100_000
            });
            expect(mounted.state).toBeTruthy();
            expect(container.children.length).toBeGreaterThan(0);
        } finally {
            (globalThis as any).document = previousDocument;
            await mounted?.dispose?.();
        }
    }

    @Test('⌘K / Ctrl+K opens the searchable session picker')
    async searchShortcutOpensSessions() {
        const doc = this.dom.window.document;
        const container = doc.createElement('div');
        doc.body.appendChild(container);
        const previousDocument = (globalThis as any).document;
        (globalThis as any).document = doc;
        const fetchImpl = (async (url: string) => {
            if (String(url).includes('/api/events')) {
                return new Response('event: connected\ndata: {}\n\n', {
                    status: 200,
                    headers: { 'Content-Type': 'text/event-stream' }
                });
            }
            return new Response(JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                result: { sessionId: 'w1', id: 'w1', messages: [], sections: [], items: [], todos: [], steps: [] }
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        let mounted: any;
        try {
            mounted = await mountAgentWebConsole({
                baseUrl: 'http://localhost:3100',
                sessionId: 'w1',
                fetchImpl,
                mount: container,
                state,
                pwa: false,
                reconnectDelayMs: 100_000
            });
            const shortcut = new this.dom.window.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true });
            doc.dispatchEvent(shortcut);
            expect(shortcut.defaultPrevented).toEqual(true);
            expect(doc.querySelector('.agent-web-sidebar')).toBeNull();
        } finally {
            (globalThis as any).document = previousDocument;
            await mounted?.dispose?.();
        }
    }

    @Test('removing an attachment chip returns focus to the composer')
    async attachmentChipRestoresComposerFocus() {
        const doc = this.dom.window.document;
        const container = doc.createElement('div');
        doc.body.appendChild(container);
        const previousDocument = (globalThis as any).document;
        (globalThis as any).document = doc;
        const fetchImpl = (async (url: string) => {
            if (String(url).includes('/api/events')) {
                return new Response('event: connected\ndata: {}\n\n', {
                    status: 200,
                    headers: { 'Content-Type': 'text/event-stream' }
                });
            }
            return new Response(JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                result: { sessionId: 'w1', id: 'w1', messages: [], sections: [], items: [], todos: [], steps: [] }
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        let mounted: any;
        try {
            mounted = await mountAgentWebConsole({
                baseUrl: 'http://localhost:3100',
                sessionId: 'w1',
                fetchImpl,
                mount: container,
                state,
                pwa: false,
                reconnectDelayMs: 100_000
            });
            mounted.state.setPendingAttachments([
                { id: 'a1', kind: 'file', path: 'notes.md', name: 'notes.md', mediaType: 'text/markdown' } as any
            ]);
            for (let index = 0; index < 64; index++) await Promise.resolve();
            const chip = container.querySelector('.input-attachment') as HTMLButtonElement | null;
            const textarea = container.querySelector('textarea.agent-input') as HTMLTextAreaElement | null;
            expect(chip).toBeTruthy();
            expect(textarea).toBeTruthy();
            chip!.focus();
            expect(doc.activeElement).toBe(chip);
            chip!.click();
            for (let index = 0; index < 64; index++) await Promise.resolve();
            expect(doc.activeElement).toBe(textarea);
        } finally {
            (globalThis as any).document = previousDocument;
            await mounted?.dispose?.();
        }
    }

    @Test('renders console component into the DOM')
    async rendersIntoDom() {
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as any;
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes[0] as HTMLElement;
        expect(root).toBeTruthy();
        const html = root.innerHTML || root.textContent || '';
        expect(html.length).toBeGreaterThan(0);
    }

    @Test('composer meta projects model, tokens, context and workspace')
    composerMeta() {
        const state: any = {
            provider: 'deepseek',
            model: 'deepseek-v4',
            modelProfile: 'strong',
            tokenUsage: { totalTokens: 1234 },
            contextPreparationSummary: 'summary',
            contextPreparationRail: 'summary',
            pendingApprovals: [],
            notice: '',
            workspace: '/tmp/w/ws2',
            status: 'idle',
            lastError: ''
        };
        const meta = new AgentConsoleComposerMetaComponent();
        meta.state = state;
        expect(meta.modelLabel).toEqual('deepseek/deepseek-v4');
        expect(meta.modelTitle).toEqual('deepseek/deepseek-v4 (strong)');
        expect(meta.tokensLabel).toEqual('1.2K tokens');
        expect(meta.contextLabel).toEqual('summary');
        expect(meta.contextWindowLabel).toEqual('');
        expect(meta.usageTokensValue).toEqual('1,234');
        expect(meta.usageCostValue).toEqual('—');
        expect(meta.usagePercentValue).toEqual('—');
        expect(meta.usageTokensLabel).toEqual('Tokens');
        expect(meta.usageCostLabel).toEqual('Cost');
        expect(meta.usageContextLabel).toEqual('Context used');
        expect(meta.usageViewLabel).toEqual('View context usage');
        const openedContext: number[] = [];
        meta.state = {
            ...state,
            modelContextWindow: 200000,
            turnTokenUsage: { promptTokens: 120000, completionTokens: 0, totalTokens: 120000 },
            messages: [
                { metadata: { usage: { cost: 1.5 } } },
                { metadata: { cost: 0.25 } }
            ],
            openContextWorkbenchAction: () => { openedContext.push(1); }
        };
        expect(meta.contextPercent).toEqual(60);
        expect(meta.contextWindowLabel).toEqual('60%');
        expect(meta.contextTone).toEqual('accent');
        expect(meta.contextWindowTitle).toContain('tokens');
        expect(meta.usageCostValue).toEqual('$1.75');
        expect(meta.usagePercentValue).toEqual('60%');
        meta.toggleUsageMenu();
        expect(meta.usageMenuOpen).toEqual(true);
        meta.openContextUsage();
        expect(meta.usageMenuOpen).toEqual(false);
        expect(openedContext).toEqual([1]);
        meta.state = { ...state, modelContextWindow: 200000, turnTokenUsage: { promptTokens: 190000, completionTokens: 0, totalTokens: 190000 } };
        expect(meta.contextPercent).toEqual(95);
        expect(meta.contextTone).toEqual('danger');
        expect(meta.workspaceLabel).toEqual('ws2');
        expect(meta.noticeLabel).toEqual('');
        expect(meta.visible).toEqual(true);
        expect(meta.statusLabel).toEqual('');
        meta.state = { ...state, status: 'reasoning' };
        expect(meta.statusLabel).toEqual('Working');
        meta.state = { ...state, lastError: 'boom' };
        expect(meta.statusLabel).toEqual('error');
    }

    @Test('key binding capture owns keys before shell shortcuts and modal Escape')
    async keybindCaptureOwnsKeys() {
        const win = this.dom.window as any;
        const seen: string[] = [];
        let open = true;
        const state: any = {
            settingsPageOpen: true,
            settingsKeybindRecordingId: 'global:ctrl+p',
            settingsKeybindCaptureAction(event: any) {
                seen.push(`${event.ctrlKey ? 'ctrl+' : ''}${event.key}`);
                event.preventDefault();
                event.stopPropagation();
                return true;
            },
            settingsPageCloseAction() { open = false; }
        };
        const dispose = await mountModalKeys(this.ctx, this.dom.window.document, state);
        try {
            const escape = new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
            win.dispatchEvent(escape);
            win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
            expect(seen).toEqual(['Escape', 'ctrl+k']);
            expect(open).toEqual(true);
            expect(escape.defaultPrevented).toEqual(true);
        } finally {
            dispose();
        }
    }

    @Test('Escape closes the event inspector even when the composer is not focused')
    async escapeClosesInspector() {
        const win = this.dom.window as any;
        const state: any = {
            timelineEventInspectorOpen: true,
            closeTimelineEventInspector() { this.timelineEventInspectorOpen = false; }
        };
        const dispose = await mountModalKeys(this.ctx, this.dom.window.document, state);
        try {
            win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            expect(state.timelineEventInspectorOpen).toEqual(false);
        } finally {
            dispose();
        }
    }

    @Test('focus-owned panels receive browser keys when a dialog holds focus')
    async focusPanelsReceiveKeys() {
        const win = this.dom.window as any;
        const calls: string[] = [];
        const state: any = {
            jobsFocused: true,
            focusLayers: {
                isAnyFocusActive: () => true,
                resolveShortcutKey: (key: string) => String(key || '').toLowerCase() === 'return' ? 'enter' : String(key || '').toLowerCase()
            },
            async handleFocusKey(key: string) { calls.push(key); return true; }
        };
        const dispose = await mountModalKeys(this.ctx, this.dom.window.document, state);
        try {
            const enter = new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
            win.dispatchEvent(enter);
            win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true }));
            expect(calls).toEqual(['enter', 'n']);
            // The panel owns the key: the browser default/composer submit must not run.
            expect(enter.defaultPrevented).toEqual(true);
        } finally {
            dispose();
        }
    }

    @Test('blocking select menus keep arrows, filters and Enter when focus left the composer')
    async selectMenuReceivesKeys() {
        const win = this.dom.window as any;
        const filters: string[] = [];
        const selected: string[] = [];
        const submitted: any[] = [];
        const state: any = {
            selectMenu: { kind: 'dialog', title: 'Sessions' },
            focusLayers: {
                isAnyFocusActive: () => true,
                resolveShortcutKey: (key: string) => String(key || '').toLowerCase(),
                handleMenuInput: (key: string) => { filters.push(key); return true; },
                handleSelectKey: (key: string) => { selected.push(key); return true; }
            },
            async processRawChunk(chunk: string, options: any) { submitted.push({ chunk, options }); }
        };
        const dispose = await mountModalKeys(this.ctx, this.dom.window.document, state);
        try {
            win.dispatchEvent(new win.KeyboardEvent('keydown', { key: '2', bubbles: true, cancelable: true }));
            win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
            win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
            expect(filters).toEqual(['2']);
            expect(selected).toEqual(['ArrowDown']);
            expect(submitted).toEqual([{ chunk: '\r', options: { submitOnEnter: true, ctrlKey: false, altKey: false, hasSelectMenu: true } }]);
        } finally {
            dispose();
        }
    }

    @Test('the composer routes panel keys when it keeps focus behind a dialog')
    async composerRoutesPanelKeys() {
        const win = this.dom.window as any;
        const calls: string[] = [];
        const state: any = {
            jobsFocused: true,
            focusLayers: {
                isAnyFocusActive: () => true,
                resolveShortcutKey: (key: string) => String(key || '').toLowerCase() === 'return' ? 'enter' : String(key || '').toLowerCase()
            },
            async handleFocusKey(key: string) { calls.push(key); return key === 'enter'; }
        };
        const panel = new AgentConsoleInputPanelComponent(state);
        const event = new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
        await panel.onKeydown(event);
        expect(calls).toEqual(['enter']);
        expect(event.defaultPrevented).toEqual(true);
    }

    @Test('typing inside a text field is never rerouted to a panel')
    async textFieldsKeepTyping() {
        const win = this.dom.window as any;
        const doc = this.dom.window.document;
        const calls: string[] = [];
        const state: any = {
            jobsFocused: true,
            focusLayers: {
                isAnyFocusActive: () => true,
                resolveShortcutKey: (key: string) => String(key || '').toLowerCase()
            },
            async handleFocusKey(key: string) { calls.push(key); return true; }
        };
        const input = doc.createElement('textarea');
        doc.body.appendChild(input);
        const dispose = await mountModalKeys(this.ctx, this.dom.window.document, state);
        try {
            input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true }));
            expect(calls).toEqual([]);
        } finally {
            dispose();
            input.remove();
        }
    }

    @Test('the project settings dialog captures browser keys before the composer')
    async projectSettingsCapturesKeys() {
        const win = this.dom.window as any;
        const calls: Array<{ key: string; ctrlKey?: boolean }> = [];
        const state: any = {
            projectSettingsOpen: true,
            globalKeyInputAction(key: string, modifiers: any) { calls.push({ key, ctrlKey: modifiers?.ctrlKey }); }
        };
        const dispose = await mountModalKeys(this.ctx, this.dom.window.document, state);
        try {
            win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
            win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }));
            expect(calls).toEqual([{ key: 'ArrowDown', ctrlKey: false }, { key: 's', ctrlKey: true }]);
        } finally {
            dispose();
        }
    }
}
