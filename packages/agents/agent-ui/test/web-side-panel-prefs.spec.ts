import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    WEB_EDITOR_TABS_DEFAULTS,
    AGENT_WEB_EDITOR_TABS_LIMIT,
    WEB_SIDE_PANEL_DEFAULTS,
    WEB_WORKBENCH_DEFAULTS,
    clampWebPanelWidth,
    clampWebWorkbenchWidth,
    loadWebEditorTabsPrefs,
    loadWebSidePanelPrefs,
    loadWebWorkbenchPrefs,
    normalizeWebEditorTabPath,
    normalizeWebEditorTabsPrefs,
    normalizeWebSidePanelPrefs,
    normalizeWebWorkbenchPrefs,
    saveWebEditorTabsPrefs,
    saveWebSidePanelWidth,
    saveWebWorkbenchWidth
} from '../web-console/ui-prefs';
import type { WebConfig } from '../web-console/web-config';

const CONFIG: WebConfig = { baseUrl: 'http://127.0.0.1:1' };
const WORKSPACE = '/fixture/workspace';

interface Call { method: string; params: any; }

/** Gateway stand-in: `settings.store.get/set` against an in-memory `ui.json`. */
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
            stored = body.params.data;
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { written: true } }), { status: 200 });
        }
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { message: 'unsupported' } }), { status: 400 });
    }) as typeof fetch;
    return () => { globalThis.fetch = original; };
}

@Suite('web side panel preferences')
export class WebSidePanelPrefsTest {
    @Test('defaults and clamping tolerate missing, corrupt and hostile values')
    normalize() {
        expect(normalizeWebSidePanelPrefs(null)).toEqual(WEB_SIDE_PANEL_DEFAULTS);
        expect(normalizeWebSidePanelPrefs('nope')).toEqual(WEB_SIDE_PANEL_DEFAULTS);
        expect(normalizeWebSidePanelPrefs([])).toEqual(WEB_SIDE_PANEL_DEFAULTS);
        // A single corrupt field must not reset the sibling panel.
        expect(normalizeWebSidePanelPrefs({ reviewWidth: 'wide', filesWidth: 300 })).toEqual({
            reviewWidth: WEB_SIDE_PANEL_DEFAULTS.reviewWidth,
            filesWidth: 300
        });
        expect(clampWebPanelWidth('reviewWidth', 10)).toEqual(360);
        expect(clampWebPanelWidth('reviewWidth', 5000)).toEqual(960);
        expect(clampWebPanelWidth('filesWidth', 300.6)).toEqual(301);
        expect(clampWebPanelWidth('filesWidth', Number.NaN)).toEqual(WEB_SIDE_PANEL_DEFAULTS.filesWidth);
    }

    @Test('loads normalized widths from the workspace ui store')
    async load() {
        const calls: Call[] = [];
        const restore = mockRpc({ version: 1, sidePanel: { reviewWidth: 4000, filesWidth: 'bad' } }, calls);
        try {
            const prefs = await loadWebSidePanelPrefs(CONFIG, WORKSPACE);
            expect(prefs).toEqual({ reviewWidth: 960, filesWidth: WEB_SIDE_PANEL_DEFAULTS.filesWidth });
            expect(calls).toEqual([{ method: 'settings.store.get', params: { name: 'ui.json', workspace: WORKSPACE } }]);
        } finally {
            restore();
        }
    }

    @Test('workbench layout preferences clamp and persist chat/explorer widths separately')
    async workbench() {
        expect(normalizeWebWorkbenchPrefs(null)).toEqual(WEB_WORKBENCH_DEFAULTS);
        expect(normalizeWebWorkbenchPrefs({ chatWidth: 10, explorerWidth: 'wide' })).toEqual({
            chatWidth: 360,
            explorerWidth: WEB_WORKBENCH_DEFAULTS.explorerWidth
        });
        expect(clampWebWorkbenchWidth('chatWidth', 5000)).toEqual(960);
        expect(clampWebWorkbenchWidth('explorerWidth', 300.4)).toEqual(300);
        const calls: Call[] = [];
        const restore = mockRpc({ version: 1, workbench: { chatWidth: 900, explorerWidth: 300 }, sidePanel: { filesWidth: 420 } }, calls);
        try {
            const prefs = await loadWebWorkbenchPrefs(CONFIG, WORKSPACE);
            expect(prefs).toEqual({ chatWidth: 900, explorerWidth: 300 });
            await saveWebWorkbenchWidth(CONFIG, WORKSPACE, 'chatWidth', 380);
            expect(calls.map(call => call.method)).toEqual(['settings.store.get', 'settings.store.set']);
            expect(calls[1].params).toEqual({
                name: 'ui.json',
                workspace: WORKSPACE,
                data: { workbench: { chatWidth: 380 } }
            });
        } finally {
            restore();
        }
    }

    @Test('normalizes and persists workspace editor tabs with relative paths')
    async editorTabs() {
        expect(normalizeWebEditorTabsPrefs(null)).toEqual(WEB_EDITOR_TABS_DEFAULTS);
        expect(normalizeWebEditorTabPath('../escape')).toEqual('');
        expect(normalizeWebEditorTabPath('/abs/path.ts')).toEqual('');
        expect(normalizeWebEditorTabPath('C:/windows/path.ts')).toEqual('');
        expect(normalizeWebEditorTabPath('./src\\app.ts')).toEqual('src/app.ts');
        expect(normalizeWebEditorTabsPrefs({
            openPaths: ['a.ts', '../escape', 'a.ts', 'dir/b.ts', 'a.ts'],
            activePath: 'dir/b.ts'
        })).toEqual({ openPaths: ['a.ts', 'dir/b.ts'], activePath: 'dir/b.ts' });
        expect(normalizeWebEditorTabsPrefs({ openPaths: [], activePath: 'src/only.ts' }))
            .toEqual({ openPaths: ['src/only.ts'], activePath: 'src/only.ts' });
        expect(normalizeWebEditorTabsPrefs({ openPaths: ['a.ts'], activePath: '../bad' }))
            .toEqual({ openPaths: ['a.ts'], activePath: 'a.ts' });
        const many = Array.from({ length: 40 }, (_, index) => `f${index}.ts`);
        expect(normalizeWebEditorTabsPrefs({ openPaths: many }).openPaths.length).toEqual(AGENT_WEB_EDITOR_TABS_LIMIT);

        const calls: Call[] = [];
        const restore = mockRpc({
            version: 1,
            editorTabs: { openPaths: ['src/app.ts', 'README.md'], activePath: 'README.md' }
        }, calls);
        try {
            expect(await loadWebEditorTabsPrefs(CONFIG, WORKSPACE))
                .toEqual({ openPaths: ['src/app.ts', 'README.md'], activePath: 'README.md' });
            await saveWebEditorTabsPrefs(CONFIG, WORKSPACE, {
                openPaths: ['src/app.ts', './src/a.ts'],
                activePath: 'src/a.ts'
            });
            expect(calls).toEqual([
                { method: 'settings.store.get', params: { name: 'ui.json', workspace: WORKSPACE } },
                {
                    method: 'settings.store.set',
                    params: {
                        name: 'ui.json',
                        workspace: WORKSPACE,
                        data: { editorTabs: { openPaths: ['src/app.ts', 'src/a.ts'], activePath: 'src/a.ts' } }
                    }
                }
            ]);
        } finally {
            restore();
        }
    }

    @Test('saves only the resized panel and targets the active workspace')
    async save() {
        const calls: Call[] = [];
        const restore = mockRpc({ version: 1, terminal: { font: 13 }, sidePanel: { reviewWidth: 420 } }, calls);
        try {
            await saveWebSidePanelWidth(CONFIG, WORKSPACE, 'filesWidth', 5000);
            expect(calls.map(call => call.method)).toEqual(['settings.store.set']);
            expect(calls[0].params).toEqual({
                name: 'ui.json',
                workspace: WORKSPACE,
                data: { sidePanel: { filesWidth: 720 } }
            });
        } finally {
            restore();
        }
    }
}
