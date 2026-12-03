import expect = require('expect');
import { JSDOM } from 'jsdom';
import { Suite, Test } from '@tsdi/unit';
import { AgentWebShellComponent } from '../web/shell';

function route(projectId: string, sessionId: string): string {
    const encoded = Buffer.from(projectId, 'utf8').toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=/g, '');
    return `/server/${encoded}/session/${sessionId}`;
}

function createShell(initialUrl: string, sessions: Array<{ id: string; title: string; projectId: string; lastActiveAt: number }>) {
    const router: any = {
        url: initialUrl,
        navigated: true,
        events: { subscribe: () => ({ unsubscribe: () => undefined }) },
        navigateByUrl: async (url: string) => { router.url = url; return true; }
    };
    const catalog: any = {
        list: async () => sessions,
        create: async () => ({ id: 'new-session', title: 'New session', projectId: 'workspace', lastActiveAt: 3 }),
        route,
        search: async () => [],
        pendingApprovalCount: async () => 0
    };
    const consoleHost: any = { command: async () => true, hasConsole: false };
    const workspace: any = { search: async () => [] };
    const shell = new AgentWebShellComponent(router, catalog, workspace, consoleHost, { workspace: 'test-workspace' } as any);
    return { shell, router };
}

@Suite('web shell session tabs')
export class WebShellTabsTest {
    @Test('Home keeps the open session tabs and marks the routed session active')
    async homeKeepsTabs() {
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost/home' });
        const globals = {
            window: (globalThis as any).window,
            document: (globalThis as any).document,
            localStorage: (globalThis as any).localStorage,
            location: (globalThis as any).location
        };
        (globalThis as any).window = dom.window;
        (globalThis as any).document = dom.window.document;
        (globalThis as any).localStorage = dom.window.localStorage;
        (globalThis as any).location = dom.window.location;
        try {
            const { shell, router } = createShell('/home', [
                { id: 'a', title: 'Alpha', projectId: 'workspace', lastActiveAt: 2 },
                { id: 'b', title: 'Beta', projectId: 'workspace', lastActiveAt: 1 }
            ]);
            await shell.onInit();
            expect(shell.sessionTabs.map(tab => tab.id)).toEqual(['a']);
            expect(shell.sessionTabs[0].active).toEqual(false);

            const search = dom.window.document.createElement('input');
            dom.window.document.body.appendChild(search);
            search.focus();
            dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
            // Ctrl+K is global: it opens the palette instead of navigating.
            expect(shell.paletteOpen).toEqual(true);
            expect(router.url).toEqual('/home');
            dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            expect(shell.paletteOpen).toEqual(false);
            shell.closePalette();
            search.remove();
            router.url = route('workspace', 'a');
            dom.window.document.body.focus();
            dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
            await Promise.resolve();
            expect(shell.paletteOpen).toEqual(true);
            expect(router.url).toEqual(route('workspace', 'a'));
            shell.closePalette();

            router.url = route('workspace', 'a');
            await (shell as any).refreshTabs();
            expect(shell.sessionTabs.map(tab => tab.id)).toEqual(['a']);
            expect(shell.sessionTabs[0].active).toEqual(true);

            router.url = '/home';
            await (shell as any).refreshTabs();
            expect(shell.sessionTabs.map(tab => tab.id)).toEqual(['a']);
            expect(shell.sessionTabs[0].active).toEqual(false);
            expect(dom.window.localStorage.getItem('tsdi-agent-web-tabs:test-workspace')).toEqual('["a"]');

            // A fresh Home visit restores the same open tab from storage.
            const restored = createShell('/home', [
                { id: 'a', title: 'Alpha', projectId: 'workspace', lastActiveAt: 2 }
            ]).shell;
            await restored.onInit();
            expect(restored.sessionTabs.map(tab => tab.id)).toEqual(['a']);
            expect(restored.sessionTabs[0].active).toEqual(false);
            restored.onDestroy();
            shell.onDestroy();
        } finally {
            (globalThis as any).window = globals.window;
            (globalThis as any).document = globals.document;
            (globalThis as any).localStorage = globals.localStorage;
            (globalThis as any).location = globals.location;
            dom.window.close();
        }
    }
}
