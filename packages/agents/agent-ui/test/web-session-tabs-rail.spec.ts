import expect = require('expect');
import { JSDOM } from 'jsdom';
import { Suite, Test } from '@tsdi/unit';
import {
    WEB_SESSION_TABS_DEFAULTS,
    clampWebSessionTabsWidth,
    loadWebOpenSessionIds,
    loadWebSessionTabsPrefs,
    normalizeWebSessionTabsPrefs,
    saveWebOpenSessionIds,
    saveWebSessionTabsPrefs
} from '../web-console/ui-prefs';
import { WEB_CONFIG, type WebConfig } from '../web-console/web-config';
import { Application } from '@tsdi/core';
import { ComponentsModule } from '@tsdi/components';
import { AgentModule } from '@tsdi/agent';
import { AgentUiModule } from '../src';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { Router } from '@tsdi/components/router';
import { WebShellComponent } from '../web/shell';
import { WebSessionCatalogService } from '../web-console/session-catalog';
import { WebWorkspaceService } from '../web-console/workspace-service';
import { WebConsoleHostService } from '../web-console/console-host';

const CONFIG: WebConfig = { baseUrl: 'http://127.0.0.1:1' };
const WORKSPACE = '/fixture/workspace';

interface Call { method: string; params: any; }

function mergeStore(base: any, patch: any): any {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch;
    const next = { ...(base && typeof base === 'object' && !Array.isArray(base) ? base : {}) };
    for (const [key, value] of Object.entries(patch)) {
        next[key] = value && typeof value === 'object' && !Array.isArray(value)
            ? mergeStore(next[key], value)
            : value;
    }
    return next;
}

function mockRpc(initial: any, calls: Call[]): () => void {
    const original = globalThis.fetch;
    let stored = initial;
    globalThis.fetch = (async (_url: string, init: any) => {
        const body = JSON.parse(String(init?.body || '{}'));
        calls.push({ method: body.method, params: body.params });
        if (body.method === 'settings.store.get') {
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: stored }), { status: 200 });
        }
        if (body.method === 'settings.store.set') {
            stored = mergeStore(stored, body.params.data);
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { ok: true } }), { status: 200 });
        }
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { message: 'unsupported' } }), { status: 400 });
    }) as typeof fetch;
    return () => { globalThis.fetch = original; };
}

async function settle(times = 12): Promise<void> {
    for (let index = 0; index < times; index++) {
        await Promise.resolve();
    }
}

function route(projectId: string, sessionId: string): string {
    const encoded = Buffer.from(projectId, 'utf8').toString('base64')
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
    return `/server/${encoded}/session/${sessionId}`;
}

function createShell(url: string) {
    const router: any = {
        url,
        navigated: true,
        events: { subscribe: () => ({ unsubscribe: () => undefined }) },
        navigateByUrl: async (next: string) => { router.url = next; return true; }
    };
    const catalog: any = {
        list: async () => [{ id: 'a', title: 'Alpha', projectId: 'workspace', workspace: WORKSPACE, lastActiveAt: 1 }],
        create: async () => ({ id: 'new', title: 'New', projectId: 'workspace', workspace: WORKSPACE }),
        route,
        search: async () => [],
        pendingApprovalCount: async () => 0
    };
    const consoleHost: any = { command: async () => true, hasConsole: false };
    const workspace: any = { search: async () => [] };
    return new WebShellComponent(router, catalog, workspace, consoleHost, CONFIG);
}

@Suite('web session tab rail preferences')
export class WebSessionTabsRailPrefsTest {
    @Test('defaults, placement enum and width bounds reject hostile values')
    normalize() {
        expect(normalizeWebSessionTabsPrefs(null)).toEqual(WEB_SESSION_TABS_DEFAULTS);
        expect(normalizeWebSessionTabsPrefs('nope')).toEqual(WEB_SESSION_TABS_DEFAULTS);
        expect(normalizeWebSessionTabsPrefs({ placement: 'sideways', width: 'wide' })).toEqual(WEB_SESSION_TABS_DEFAULTS);
        expect(normalizeWebSessionTabsPrefs({ placement: 'left', width: 5000 })).toEqual({ placement: 'left', width: 420 });
        expect(clampWebSessionTabsWidth(10)).toEqual(180);
        expect(clampWebSessionTabsWidth(233.4)).toEqual(233);
        expect(clampWebSessionTabsWidth(Number.NaN)).toEqual(WEB_SESSION_TABS_DEFAULTS.width);
    }

    @Test('loads the rail layout from the workspace ui store')
    async load() {
        const calls: Call[] = [];
        const restore = mockRpc({ version: 1, sidePanel: { reviewWidth: 500 }, sessionTabs: { placement: 'left', width: 360 } }, calls);
        try {
            expect(await loadWebSessionTabsPrefs(CONFIG, WORKSPACE)).toEqual({ placement: 'left', width: 360 });
            expect(calls).toEqual([{ method: 'settings.store.get', params: { name: 'ui.json', workspace: WORKSPACE } }]);
        } finally {
            restore();
        }
    }

    @Test('saves placement and width as separate sessionTabs patches')
    async save() {
        const calls: Call[] = [];
        const restore = mockRpc({ version: 1, terminal: { font: 13 } }, calls);
        try {
            await saveWebSessionTabsPrefs(CONFIG, WORKSPACE, { placement: 'left' });
            await saveWebSessionTabsPrefs(CONFIG, WORKSPACE, { width: 999 });
            expect(calls.map(call => call.method)).toEqual(['settings.store.set', 'settings.store.set']);
            expect(calls[0].params).toEqual({ name: 'ui.json', workspace: WORKSPACE, data: { sessionTabs: { placement: 'left' } } });
            expect(calls[1].params).toEqual({ name: 'ui.json', workspace: WORKSPACE, data: { sessionTabs: { width: 420 } } });
        } finally {
            restore();
        }
    }

    @Test('loads and saves the open-tab list in the same workspace ui store')
    async openTabs() {
        const calls: Call[] = [];
        const restore = mockRpc({ sessionTabs: { placement: 'left', openSessionIds: [' b ', 'a', 'b'] } }, calls);
        try {
            expect(await loadWebOpenSessionIds(CONFIG, WORKSPACE)).toEqual(['b', 'a']);
            await saveWebOpenSessionIds(CONFIG, WORKSPACE, [' c ', '', 'b']);
            expect(calls).toEqual([
                { method: 'settings.store.get', params: { name: 'ui.json', workspace: WORKSPACE } },
                {
                    method: 'settings.store.set',
                    params: { name: 'ui.json', workspace: WORKSPACE, data: { sessionTabs: { openSessionIds: ['c', 'b'] } } }
                }
            ]);
        } finally {
            restore();
        }
    }

    @Test('the shell restores the rail, toggles it and persists the resized width')
    async shellRail() {
        const globals = {
            window: (globalThis as any).window,
            document: (globalThis as any).document,
            localStorage: (globalThis as any).localStorage,
            location: (globalThis as any).location
        };
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost/' });
        (globalThis as any).window = dom.window;
        (globalThis as any).document = dom.window.document;
        (globalThis as any).localStorage = dom.window.localStorage;
        (globalThis as any).location = dom.window.location;
        const calls: Call[] = [];
        const restore = mockRpc({ sessionTabs: { placement: 'left', width: 300 } }, calls);
        try {
            const shell = createShell(route('workspace', 'a'));
            await shell.onInit();
            expect(shell.workspacePath).toEqual(WORKSPACE);
            expect(shell.tabsPlacement).toEqual('left');
            expect(shell.tabRailWidth).toEqual(300);

            shell.toggleTabsPlacement();
            expect(shell.tabsPlacement).toEqual('top');
            await settle();
            expect(calls.filter(call => call.method === 'settings.store.set' && 'placement' in (call.params?.data?.sessionTabs || {}))).toEqual([{
                method: 'settings.store.set',
                params: { name: 'ui.json', workspace: WORKSPACE, data: { sessionTabs: { placement: 'top' } } }
            }]);

            shell.resizeTabRail(1000);
            expect(shell.tabRailWidth).toEqual(420);
            shell.persistTabRailWidth();
            await settle();
            expect(calls.filter(call => call.method === 'settings.store.set' && 'width' in (call.params?.data?.sessionTabs || {}))[0].params)
                .toEqual({ name: 'ui.json', workspace: WORKSPACE, data: { sessionTabs: { width: 420 } } });

            shell.onDestroy();
        } finally {
            restore();
            (globalThis as any).window = globals.window;
            (globalThis as any).document = globals.document;
            (globalThis as any).localStorage = globals.localStorage;
            (globalThis as any).location = globals.location;
            dom.window.close();
        }
    }
}


@Suite('web shell tab close affordance')
export class WebShellTabCloseIconTest {
    @Test('renders a readable close icon (sm) for every session tab')
    async closeIconSize() {
        const dom = new JSDOM('<!DOCTYPE html><html><body><div id="mount"></div></body></html>', { url: 'http://localhost/home' });
        const original = { window: (globalThis as any).window, document: (globalThis as any).document, fetch: globalThis.fetch };
        (globalThis as any).window = dom.window;
        (globalThis as any).document = dom.window.document;
        globalThis.fetch = (async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }), { status: 200 })) as any;
        const prev = { window: original.window, document: original.document, location: (globalThis as any).location };
        (globalThis as any).location = dom.window.location;
        let ctx: any;
        try {
            const router: any = { url: '/home', navigated: true, events: { subscribe: () => ({ unsubscribe: () => undefined }) }, navigateByUrl: async () => true };
            const catalog: any = { list: async () => [{ id: 'a', title: 'Alpha', projectId: 'workspace', lastActiveAt: 1 }], create: async () => null, route, search: async () => [], pendingApprovalCount: async () => 0 };
            const workspace: any = { search: async () => [] };
            const consoleHost: any = { command: async () => true, hasConsole: false, subscribeState: () => () => undefined };
            ctx = await Application.run(WebShellComponent, {
                deps: [HtmlTemplateModule, ComponentsModule, AgentModule, AgentUiModule],
                providers: [
                    { provide: DOCUMENT, useValue: dom.window.document },
                    { provide: Router, useValue: router },
                    { provide: WEB_CONFIG, useValue: CONFIG },
                    { provide: WebSessionCatalogService, useValue: catalog },
                    { provide: WebWorkspaceService, useValue: workspace },
                    { provide: WebConsoleHostService, useValue: consoleHost }
                ]
            });
            const ref: any = ctx.runners.getRef(WebShellComponent);
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            const close = root.querySelector('.agent-web-shell-tab-close .tsdi-icon') as HTMLElement | null;
            expect(!!close).toEqual(true);
            expect(close!.getAttribute('class') || '').toContain('tsdi-icon-sm');
            expect(close!.getAttribute('data-icon')).toEqual('close');
        } finally {
            await ctx?.close?.();
            globalThis.fetch = original.fetch as any;
            (globalThis as any).window = original.window;
            (globalThis as any).document = original.document;
            (globalThis as any).location = prev.location;
            dom.window.close();
        }
    }
}
