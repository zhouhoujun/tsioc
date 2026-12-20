import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentWebWorkspaceService } from '../web-console/workspace-service';
import { AgentWebWorkspaceFilesComponent } from '../web/workspace-files';

type WorkspaceTestEntry = { name: string; kind: 'file' | 'directory' };

function moveWorkspaceTestEntry(tree: Record<string, WorkspaceTestEntry[]>, from: string, to: string): void {
    const split = (path: string): [string, string] => {
        const slash = path.lastIndexOf('/');
        return slash < 0 ? ['', path] : [path.slice(0, slash), path.slice(slash + 1)];
    };
    const [fromParent, fromName] = split(from);
    const [toParent, toName] = split(to);
    const entry = (tree[fromParent] || []).find(candidate => candidate.name === fromName);
    if (!entry) {
        throw new Error(`Missing ${from}`);
    }
    tree[fromParent] = (tree[fromParent] || []).filter(candidate => candidate.name !== fromName);
    tree[toParent] = [...(tree[toParent] || []).filter(candidate => candidate.name !== toName), { ...entry, name: toName }];
    const subtree: Record<string, WorkspaceTestEntry[]> = {};
    for (const key of Object.keys(tree)) {
        if (key === from || key.startsWith(`${from}/`)) {
            subtree[to + key.slice(from.length)] = tree[key];
        }
    }
    for (const key of Object.keys(tree)) {
        if (key === from || key.startsWith(`${from}/`)) {
            delete tree[key];
        }
    }
    Object.assign(tree, subtree);
}

function makeWorkspaceDragEvent(extra: Record<string, unknown> = {}): any {
    const data: Record<string, string> = {};
    const event: any = {
        prevented: false,
        stopped: false,
        target: {},
        dataTransfer: {
            effectAllowed: '',
            dropEffect: '',
            data,
            setData: (type: string, value: string) => { data[type] = value; }
        },
        preventDefault: () => { event.prevented = true; },
        stopPropagation: () => { event.stopped = true; },
        ...extra
    };
    return event;
}

@Suite('web workspace files')
export class WebWorkspaceFilesTest {
    @Test('lists and reads through the gateway workspace rpc')
    async service() {
        const originalFetch = globalThis.fetch;
        const calls: string[] = [];
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            calls.push(body.method);
            const result = body.method === 'workspace.list'
                ? [{ name: 'src', kind: 'directory' }, { name: '.tsdi-agent', kind: 'directory' }, { name: 'app.ts', kind: 'file' }]
                : body.method === 'workspace.write'
                    ? { path: 'app.ts', size: 2, updatedAt: 3, written: true }
                    : { path: 'app.ts', content: 'export const answer = 42;', binary: false, truncated: false, size: 24, updatedAt: 1 };
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });
        }) as any;
        try {
            const service = new AgentWebWorkspaceService({ baseUrl: 'http://localhost:3100' } as any);
            const entries = await service.list('/ws');
            // The agent's private storage directory is never offered.
            expect(entries.map(entry => entry.name)).toEqual(['src', 'app.ts']);
            const file = await service.read('/ws/app.ts');
            expect(file.content).toEqual('export const answer = 42;');
            await service.write('/ws/app.ts', 'ok', file.updatedAt);
            expect(calls).toEqual(['workspace.list', 'workspace.read', 'workspace.write']);
        } finally {
            globalThis.fetch = originalFetch;
        }
    }

    @Test('adds and removes workspace roots through rpc')
    async roots() {
        const originalFetch = globalThis.fetch;
        const calls: Array<{ method: string; params: any }> = [];
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            calls.push({ method: body.method, params: body.params });
            const result = body.method === 'workspace.root.add'
                ? ['/ws', body.params.path]
                : body.method === 'workspace.root.remove'
                    ? ['/ws']
                    : ['/ws', '/extra'];
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });
        }) as any;
        try {
            const service = new AgentWebWorkspaceService({ baseUrl: 'http://localhost:3100' } as any);
            expect(await service.roots()).toEqual(['/ws', '/extra']);
            expect(await service.addRoot('/new')).toEqual(['/ws', '/new']);
            expect(await service.removeRoot('/extra')).toEqual(['/ws']);
            expect(calls).toEqual([
                { method: 'workspace.roots', params: {} },
                { method: 'workspace.root.add', params: { path: '/new' } },
                { method: 'workspace.root.remove', params: { path: '/extra' } }
            ]);
        } finally {
            globalThis.fetch = originalFetch;
        }
    }

    @Test('moves paths and manages trash through rpc')
    async moveAndTrash() {
        const originalFetch = globalThis.fetch;
        const calls: Array<{ method: string; params: any }> = [];
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            calls.push({ method: body.method, params: body.params });
            const result = body.method === 'workspace.trash.list'
                ? [{ id: 't1', name: 'app.ts', originalPath: 'src/app.ts', kind: 'file', deletedAt: 10 }]
                : { ok: true };
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });
        }) as any;
        try {
            const service = new AgentWebWorkspaceService({ baseUrl: 'http://localhost:3100' } as any);
            await service.move('src/app.ts', 'src/main.ts');
            const trash = await service.trash();
            expect(trash).toEqual([{ id: 't1', name: 'app.ts', originalPath: 'src/app.ts', kind: 'file', deletedAt: 10 }]);
            await service.restoreTrash('t1');
            await service.purgeTrash('t1');
            await service.purgeTrash();
            expect(calls).toEqual([
                { method: 'workspace.move', params: { from: 'src/app.ts', to: 'src/main.ts' } },
                { method: 'workspace.trash.list', params: {} },
                { method: 'workspace.trash.restore', params: { id: 't1' } },
                { method: 'workspace.trash.purge', params: { id: 't1' } },
                { method: 'workspace.trash.purge', params: {} }
            ]);
        } finally {
            globalThis.fetch = originalFetch;
        }
    }

    @Test('shows an outline for the selected file')
    async symbols() {
        const service: any = {
            list: async () => [],
            read: async (path: string) => ({ path, content: 'export class App {}\nexport function run() {}', binary: false, truncated: false, size: 20, updatedAt: 1 })
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.onInit();
        await component.openFile('/ws/app.ts');
        expect(component.symbols.map(symbol => symbol.name)).toEqual(['App', 'run']);
        component.toggleSymbols();
        expect(component.showSymbols).toEqual(true);
        component.toggleSymbols();
        expect(component.showSymbols).toEqual(false);
    }

    @Test('exposes preview actions through the opened file and tree context menus')
    async previewContextMenu() {
        const written: Array<{ path: string; content: string }> = [];
        const commands: string[] = [];
        const service: any = {
            list: async () => [{ name: 'a.ts', kind: 'file' }, { name: 'b.ts', kind: 'file' }],
            read: async (path: string) => ({
                path,
                content: 'export class App {}\nexport function run() {}',
                binary: false,
                truncated: false,
                size: 42,
                updatedAt: 1
            }),
            write: async (path: string, content: string) => { written.push({ path, content }); }
        };
        const host: any = { filesOpen: true, command: async (command: string) => { commands.push(command); return true; } };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        const settle = async (): Promise<void> => {
            await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 0));
        };
        await component.onInit();
        await component.openFile('/ws/a.ts');
        const openPreview = (target: unknown = { closest: () => null }): any => {
            const event: any = {
                target, clientX: 44, clientY: 55,
                prevented: false, stopped: false,
                preventDefault: () => { event.prevented = true; },
                stopPropagation: () => { event.stopped = true; }
            };
            component.openPreviewMenu(event);
            return event;
        };
        const previewMenu = openPreview();
        expect([previewMenu.prevented, previewMenu.stopped, component.rowMenuOpen, component.rowMenuPreview])
            .toEqual([true, true, true, true]);
        expect([component.rowMenuX, component.rowMenuY]).toEqual([44, 55]);
        expect(component.rowMenuItems.map(item => item.id)).toEqual(['symbols', 'edit', 'rename', 'move', 'delete', 'diff']);

        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'symbols')!);
        expect(component.showSymbols).toEqual(true);
        openPreview();
        expect(component.rowMenuItems.find(item => item.id === 'symbols')?.shortcut).toEqual('✓');
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'symbols')!);
        expect(component.showSymbols).toEqual(false);

        openPreview();
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'edit')!);
        expect([component.editing, component.draft]).toEqual([true, 'export class App {}\nexport function run() {}']);
        openPreview();
        expect(component.rowMenuItems.map(item => item.id)).toEqual(['save', 'cancel']);
        component.updateDraft('changed');
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'save')!);
        await settle();
        expect(written).toEqual([{ path: '/ws/a.ts', content: 'changed' }]);
        expect(component.editing).toEqual(false);

        openPreview();
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'rename')!);
        expect([component.renameOpen, component.actionTarget]).toEqual([true, '']);
        component.cancelRename();
        openPreview();
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'move')!);
        expect([component.moveOpen, component.actionTarget]).toEqual([true, '']);
        component.cancelMove();
        openPreview();
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'delete')!);
        expect([component.deleteConfirm, component.actionTarget]).toEqual([true, '']);
        openPreview();
        expect(component.rowMenuItems.find(item => item.id === 'delete')?.label).toEqual('Confirm delete');
        component.cancelRowDelete();
        openPreview();
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'diff')!);
        expect(commands).toEqual(['/diff']);

        component.openRowMenu(component.rows.find(row => row.path === '/ws/b.ts')!, {
            preventDefault: () => undefined, clientX: 10, clientY: 20
        } as any);
        expect(component.rowMenuItems.map(item => item.id)).toEqual([
            'open', 'edit', 'rename', 'move', 'delete', 'diff', 'mode-files', 'mode-changes', 'mode-trash', 'refresh', 'close'
        ]);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'edit')!);
        await settle();
        expect([component.selectedPath, component.editing]).toEqual(['/ws/b.ts', true]);
        component.cancelEdit();
        component.openRowMenu(component.rows.find(row => row.path === '/ws/b.ts')!, {
            preventDefault: () => undefined, clientX: 10, clientY: 20
        } as any);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'diff')!);
        expect(commands).toEqual(['/diff', '/diff']);
    }

    @Test('reloads the tree when the bound workspace path changes')
    async workspacePathReload() {
        const listed: string[] = [];
        const service: any = {
            list: async (directory: string) => { listed.push(directory); return []; },
            read: async (path: string) => ({ path, content: '', binary: false, truncated: false, size: 0, updatedAt: 1 })
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        component.workspacePath = '/ws';
        await component.onInit();
        expect(listed).toEqual(['/ws']);
        component.workspacePath = '/ws/next';
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(listed).toEqual(['/ws', '/ws/next']);
    }

    @Test('switches modes and runs drawer actions from tree context menus')
    async treeContextMenuActions() {
        const listed: string[] = [];
        const diffStagedCalls: boolean[] = [];
        let trashCalls = 0;
        const service: any = {
            list: async (directory: string) => { listed.push(directory); return []; },
            read: async (path: string) => ({ path, content: '', binary: false, truncated: false, size: 0, updatedAt: 1 }),
            diff: async (staged = false) => {
                diffStagedCalls.push(staged);
                return { available: true, staged, files: [], text: '' };
            },
            trash: async () => { trashCalls += 1; return []; }
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        const settle = async (): Promise<void> => {
            await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        };
        const openMenu = () => {
            const event: any = {
                prevented: false, stopped: false, clientX: 20, clientY: 30,
                preventDefault: () => { event.prevented = true; },
                stopPropagation: () => { event.stopped = true; }
            };
            component.openTreeMenu(event);
            return event;
        };
        await component.onInit();
        const filesMenu = openMenu();
        expect([filesMenu.prevented, filesMenu.stopped, component.rowMenuOpen, component.rowMenuPath])
            .toEqual([true, true, true, '']);
        expect([component.rowMenuX, component.rowMenuY]).toEqual([20, 30]);
        expect(component.rowMenuItems.map(item => item.id)).toEqual([
            'newFile', 'newFolder', 'mode-files', 'mode-changes', 'mode-trash', 'refresh', 'close'
        ]);
        expect(component.rowMenuItems.find(item => item.id === 'mode-files')?.shortcut).toEqual('✓');
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'newFile')!);
        expect([component.createOpen, component.createKind, component.createPath]).toEqual([true, 'file', '']);
        component.cancelCreate();

        openMenu();
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'mode-changes')!);
        await settle();
        expect(component.mode).toEqual('changes');
        expect(diffStagedCalls).toEqual([false]);
        openMenu();
        expect(component.rowMenuItems.map(item => item.id)).toEqual([
            'mode-files', 'mode-changes', 'mode-trash', 'diff-unstaged', 'diff-staged', 'refresh', 'close'
        ]);
        expect(component.rowMenuItems.find(item => item.id === 'diff-unstaged')?.shortcut).toEqual('✓');
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'diff-staged')!);
        await settle();
        expect(component.diffStaged).toEqual(true);
        expect(diffStagedCalls).toEqual([false, true]);
        openMenu();
        expect(component.rowMenuItems.find(item => item.id === 'diff-staged')?.shortcut).toEqual('✓');
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'diff-staged')!);
        expect(diffStagedCalls).toEqual([false, true]);

        openMenu();
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'mode-trash')!);
        await settle();
        expect(component.mode).toEqual('trash');
        expect(trashCalls).toEqual(1);
        openMenu();
        expect(component.rowMenuItems.map(item => item.id)).toEqual([
            'mode-files', 'mode-changes', 'mode-trash', 'refresh', 'close'
        ]);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'mode-files')!);
        await settle();
        expect(component.mode).toEqual('files');

        const listedBefore = listed.length;
        openMenu();
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'refresh')!);
        await settle();
        expect(listed.length).toBeGreaterThan(listedBefore);
        openMenu();
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'close')!);
        expect(host.filesOpen).toEqual(false);
    }

    @Test('refresh keeps expanded dirs, filters, paging and preview state')
    async refreshTreeState() {
        const tree: Record<string, Array<{ name: string; kind: 'file' | 'directory' }>> = {
            '/ws': [{ name: 'src', kind: 'directory' }],
            '/ws/src': [{ name: 'app.ts', kind: 'file' }]
        };
        let version = 1;
        const listed: string[] = [];
        const read: string[] = [];
        const service: any = {
            list: async (directory: string) => { listed.push(directory); return (tree[directory] || []).slice(); },
            read: async (path: string) => {
                read.push(path);
                return { path, content: `content:${path}:${version}`, binary: false, truncated: false, size: 1, updatedAt: 1 };
            },
            search: async () => ['src/app.ts']
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.onInit();
        await component.activate(component.rows.find(row => row.path === '/ws/src')!);
        await component.openFile('/ws/src/app.ts');
        expect(component.preview?.content).toEqual('content:/ws/src/app.ts:1');

        tree['/ws/src'] = [...tree['/ws/src'], { name: 'new.ts', kind: 'file' }];
        version = 2;
        listed.length = 0;
        component.treePageSize = 1;
        component.pageLimits = { '/ws/src': 2 };
        component.treeFilter = 'app';
        await component.runTreeFilter();
        await component.refreshTree();
        expect(listed).toEqual(['/ws', '/ws/src']);
        expect(component.expanded).toContain('/ws/src');
        expect(component.rows.some(row => row.path === '/ws/src/new.ts')).toEqual(true);
        expect(component.pageLimits).toEqual({ '/ws/src': 2 });
        expect(component.treeFilter).toEqual('app');
        expect(component.filterResults).toEqual(['src/app.ts']);
        expect(component.selectedPath).toEqual('/ws/src/app.ts');
        expect(component.preview?.content).toEqual('content:/ws/src/app.ts:2');

        component.editing = true;
        component.draft = 'unsaved draft';
        version = 3;
        read.length = 0;
        await component.refreshTree();
        expect(read).toEqual([]);
        expect(component.editing).toEqual(true);
        expect(component.draft).toEqual('unsaved draft');
        expect(component.preview?.content).toEqual('content:/ws/src/app.ts:2');
    }

    @Test('lists, restores and purges trash entries')
    async trashUi() {
        let entries: any[] = [
            { id: 't1', name: 'app.ts', originalPath: '/ws/app.ts', kind: 'file', deletedAt: 20 },
            { id: 't2', name: 'src', originalPath: '/ws/src', kind: 'directory', deletedAt: 10 }
        ];
        const restored: string[] = [];
        const purged: string[] = [];
        const service: any = {
            list: async () => [],
            read: async (path: string) => ({ path, content: '', binary: false, truncated: false, size: 0, updatedAt: 1 }),
            trash: async () => entries.slice(),
            restoreTrash: async (id: string) => { restored.push(id); entries = entries.filter(entry => entry.id !== id); },
            purgeTrash: async (id?: string) => { purged.push(id || 'all'); entries = id ? entries.filter(entry => entry.id !== id) : []; }
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.loadTrash();
        expect(component.trashEntries.map(entry => entry.id)).toEqual(['t1', 't2']);
        await component.restoreTrashEntry(component.trashEntries[0]);
        expect(restored).toEqual(['t1']);
        expect(component.trashEntries.map(entry => entry.id)).toEqual(['t2']);

        component.requestPurge(component.trashEntries[0]);
        expect(purged).toEqual([]);
        expect(component.purgeConfirm).toEqual('t2');
        await component.purgeTrashEntry(component.trashEntries[0]);
        expect(purged).toEqual(['t2']);
        expect(component.trashEntries).toEqual([]);

        entries = [{ id: 't3', name: 'b.ts', originalPath: '/ws/b.ts', kind: 'file', deletedAt: 5 }];
        await component.loadTrash();
        component.requestEmptyTrash();
        expect(purged).toEqual(['t2']);
        await component.emptyTrash();
        expect(purged).toEqual(['t2', 'all']);
        expect(component.trashEntries).toEqual([]);
    }

    @Test('refreshes the directory tree after move and delete')
    async refreshTree() {
        const tree: Record<string, Array<{ name: string; kind: string }>> = {
            '/ws': [{ name: 'src', kind: 'directory' }],
            '/ws/src': [{ name: 'app.ts', kind: 'file' }]
        };
        const service: any = {
            list: async (directory: string) => (tree[directory] || []).slice(),
            read: async (path: string) => ({ path, content: 'x', binary: false, truncated: false, size: 1, updatedAt: 1 }),
            move: async (from: string, to: string) => {
                const name = from.split('/').pop();
                tree['/ws/src'] = tree['/ws/src'].map(entry => entry.name === name ? { ...entry, name: String(to.split('/').pop()) } : entry);
            },
            remove: async (path: string) => {
                const name = path.split('/').pop();
                for (const key of Object.keys(tree)) {
                    tree[key] = tree[key].filter(entry => entry.name !== name);
                }
            }
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.onInit();
        await component.activate(component.rows[0]);
        await component.activate(component.rows.find(row => row.name === 'app.ts')!);
        component.movePath = '/ws/src/main.ts';
        await component.moveFile();
        expect(component.rows.map(row => row.path)).toEqual(['/ws/src', '/ws/src/main.ts']);
        await component.deleteFile();
        expect(component.rows.map(row => row.path)).toEqual(['/ws/src']);
    }

    @Test('moves multiple selected paths into a destination directory')
    async batchMove() {
        const moved: Array<{ from: string; to: string }> = [];
        const service: any = {
            move: async (from: string, to: string) => { moved.push({ from, to }); },
            list: async () => [],
            read: async (path: string) => ({ path, content: '', binary: false, truncated: false, size: 0, updatedAt: 1 })
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        component.selectedPaths = ['/ws/a.ts', '/ws/src'];
        component.batchMovePath = '/ws/dest';
        await component.batchMove();
        expect(moved).toEqual([
            { from: '/ws/a.ts', to: '/ws/dest/a.ts' },
            { from: '/ws/src', to: '/ws/dest/src' }
        ]);
        expect(component.selectedPaths).toEqual([]);
        expect(component.batchMoveOpen).toEqual(false);
    }

    @Test('sorts directories before files with a natural name order')
    async sortedList() {
        const originalFetch = globalThis.fetch;
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            const result = [
                { name: 'zeta.ts', kind: 'file' },
                { name: 'src', kind: 'directory' },
                { name: 'Alpha', kind: 'directory' },
                { name: 'item10.ts', kind: 'file' },
                { name: 'item2.ts', kind: 'file' }
            ];
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });
        }) as any;
        try {
            const service = new AgentWebWorkspaceService({ baseUrl: 'http://localhost:3100' } as any);
            const entries = await service.list('/ws');
            expect(entries.map(entry => entry.name)).toEqual(['Alpha', 'src', 'item2.ts', 'item10.ts', 'zeta.ts']);
        } finally {
            globalThis.fetch = originalFetch;
        }
    }

    @Test('paginates wide directories behind a more row and reveals nested files')
    async paginationAndReveal() {
        const tree: Record<string, Array<{ name: string; kind: string }>> = {
            '/ws': [
                { name: 'src', kind: 'directory' }, { name: 'a.ts', kind: 'file' }, { name: 'b.ts', kind: 'file' },
                { name: 'c.ts', kind: 'file' }, { name: 'd.ts', kind: 'file' }, { name: 'e.ts', kind: 'file' }
            ],
            '/ws/src': [{ name: 'deep', kind: 'directory' }],
            '/ws/src/deep': [{ name: 'app.ts', kind: 'file' }, { name: 'third.ts', kind: 'file' }, { name: 'zzz.ts', kind: 'file' }]
        };
        const service: any = {
            list: async (directory: string) => (tree[directory] || []).slice(),
            read: async (path: string) => ({ path, content: '', binary: false, truncated: false, size: 0, updatedAt: 1 })
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        component.treePageSize = 2;
        await component.onInit();
        expect(component.rows.map(row => row.more ? `more:${row.remaining}` : row.name)).toEqual(['src', 'a.ts', 'more:4']);
        component.showMoreRows(component.rows[2]);
        expect(component.rows.map(row => row.more ? `more:${row.remaining}` : row.name)).toEqual(['src', 'a.ts', 'b.ts', 'c.ts', 'more:2']);
        component.showMoreRows(component.rows[4]);
        expect(component.rows.map(row => row.more ? `more:${row.remaining}` : row.name)).toEqual(['src', 'a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts']);

        const scrolled: Array<{ path: string; options: any }> = [];
        const viewport = {
            querySelectorAll: () => [{
                getAttribute: (name: string) => name === 'data-workspace-path' ? '/ws/src/deep/zzz.ts' : null,
                scrollIntoView: (options: any) => { scrolled.push({ path: '/ws/src/deep/zzz.ts', options }); }
            }],
            scrollTop: 0
        };
        (component as any).fileTree = { viewport: { nativeElement: viewport } };
        component.pageLimits = {};
        await component.revealPath('/ws/src/deep/zzz.ts');
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(component.expanded).toContain('/ws/src');
        expect(component.expanded).toContain('/ws/src/deep');
        expect(scrolled).toEqual([{ path: '/ws/src/deep/zzz.ts', options: { block: 'nearest' } }]);
        // Only the directory that needed the third row widened its page.
        expect(component.pageLimits).toEqual({ '/ws/src/deep': 3 });
    }

    @Test('filters the tree through workspace search and opens filter hits')
    async treeFilter() {
        const searches: Array<{ query: string; limit: number }> = [];
        const tree: Record<string, Array<{ name: string; kind: string }>> = {
            '/ws': [{ name: 'src', kind: 'directory' }, { name: 'README.md', kind: 'file' }],
            '/ws/src': [{ name: 'app.ts', kind: 'file' }]
        };
        const service: any = {
            list: async (directory: string) => (tree[directory] || []).slice(),
            read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 }),
            search: async (query: string, limit: number) => {
                searches.push({ query, limit });
                return ['src/app.ts', 'src/app.css'];
            }
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.onInit();
        component.onTreeFilterInput({ target: { value: 'a' } } as any);
        await Promise.resolve();
        expect(component.filterActive).toEqual(false);
        expect(searches).toEqual([]);
        component.onTreeFilterInput({ target: { value: 'app' } } as any);
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(component.filterActive).toEqual(true);
        expect(searches).toEqual([{ query: 'app', limit: 40 }]);
        expect(component.filterResults).toEqual(['src/app.ts', 'src/app.css']);
        await component.openFilterResult('src/app.ts');
        expect(component.treeFilter).toEqual('');
        expect(component.filterResults).toEqual([]);
        expect(component.selectedPath).toEqual('src/app.ts');
        expect(component.preview?.content).toEqual('content:src/app.ts');
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(component.expanded).toContain('/ws/src');
    }

    @Test('navigates filter results from the keyboard and clears back to the filter input')
    async filterKeyboard() {
        const tree: Record<string, Array<{ name: string; kind: string }>> = {
            '/ws': [{ name: 'src', kind: 'directory' }, { name: 'README.md', kind: 'file' }],
            '/ws/src': [{ name: 'app.ts', kind: 'file' }]
        };
        const service: any = {
            list: async (directory: string) => (tree[directory] || []).slice(),
            read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 }),
            search: async () => ['src/app.ts', 'src/app.css', 'src/app.test.ts']
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.onInit();
        component.onTreeFilterInput({ target: { value: 'app' } } as any);
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(component.filterResults).toEqual(['src/app.ts', 'src/app.css', 'src/app.test.ts']);

        const focusedResults: string[] = [];
        let inputFocused = 0;
        const resultElements = component.filterResults.map(path => ({
            getAttribute: (name: string) => name === 'data-workspace-filter-path' ? path : null,
            focus: () => { focusedResults.push(path); },
            scrollIntoView: () => undefined
        }));
        const viewport = {
            clientHeight: 78,
            querySelectorAll: (selector: string) => selector.includes('.agent-web-workspace-results') ? resultElements : [],
            querySelector: () => null
        };
        (component as any).fileTree = { viewport: { nativeElement: viewport } };
        (component as any).filterInput = { nativeElement: { focus: () => { inputFocused += 1; } } };
        const settle = async (): Promise<void> => {
            await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        };
        const key = (handler: (event: any) => void, name: string, extra: Record<string, unknown> = {}) => {
            const event = {
                key: name, prevented: false, stopped: false,
                preventDefault: () => { event.prevented = true; },
                stopPropagation: () => { event.stopped = true; },
                ...extra
            };
            handler(event);
            return event;
        };

        expect(component.filterResultTabIndex('src/app.ts', 0)).toEqual(0);
        expect(component.filterResultTabIndex('src/app.css', 1)).toEqual(-1);
        component.rememberFilterFocus('src/app.css');
        expect(component.filterResultTabIndex('src/app.ts', 0)).toEqual(-1);
        expect(component.filterResultTabIndex('src/app.css', 1)).toEqual(0);
        component.filterFocusPath = '';

        const down = key(event => component.onTreeFilterKeydown(event), 'ArrowDown');
        expect([down.prevented, down.stopped]).toEqual([true, true]);
        await settle();
        expect(focusedResults).toEqual(['src/app.ts']);
        expect(component.filterFocusPath).toEqual('src/app.ts');

        key(event => component.onFilterResultKeydown('src/app.ts', event), 'ArrowDown');
        await settle();
        expect(focusedResults[focusedResults.length - 1]).toEqual('src/app.css');
        key(event => component.onFilterResultKeydown('src/app.css', event), 'End');
        await settle();
        expect(focusedResults[focusedResults.length - 1]).toEqual('src/app.test.ts');
        key(event => component.onFilterResultKeydown('src/app.test.ts', event), 'Home');
        await settle();
        expect(focusedResults[focusedResults.length - 1]).toEqual('src/app.ts');
        const escapeResult = key(event => component.onFilterResultKeydown('src/app.ts', event), 'Escape');
        expect([escapeResult.prevented, escapeResult.stopped]).toEqual([true, true]);
        await settle();
        expect(component.treeFilter).toEqual('');
        expect(component.filterResults).toEqual([]);
        expect(inputFocused).toEqual(1);

        component.onTreeFilterInput({ target: { value: 'app' } } as any);
        await new Promise(resolve => setTimeout(resolve, 0));
        key(event => component.onTreeFilterKeydown(event), 'ArrowUp');
        await settle();
        expect(focusedResults[focusedResults.length - 1]).toEqual('src/app.test.ts');
        const escapeInput = key(event => component.onTreeFilterKeydown(event), 'Escape');
        expect([escapeInput.prevented, escapeInput.stopped]).toEqual([true, true]);
        await settle();
        expect(component.treeFilter).toEqual('');
        expect(inputFocused).toEqual(2);

        component.onTreeFilterInput({ target: { value: 'app' } } as any);
        await new Promise(resolve => setTimeout(resolve, 0));
        const enter = key(event => component.onTreeFilterKeydown(event), 'Enter');
        expect([enter.prevented, enter.stopped]).toEqual([true, true]);
        await new Promise(resolve => setTimeout(resolve, 0));
        await settle();
        expect(component.treeFilter).toEqual('');
        expect(component.filterResults).toEqual([]);
        expect(component.selectedPath).toEqual('src/app.ts');
        expect(component.preview?.content).toEqual('content:src/app.ts');
    }

    @Test('opens filter result context actions and routes mutations back to the tree')
    async filterResultContextActions() {
        const tree: Record<string, Array<{ name: string; kind: string }>> = {
            '/ws': [{ name: 'src', kind: 'directory' }],
            '/ws/src': [{ name: 'app.ts', kind: 'file' }, { name: 'util.ts', kind: 'file' }]
        };
        const renames: Array<{ from: string; to: string }> = [];
        const service: any = {
            list: async (directory: string) => (tree[directory] || []).slice(),
            read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 }),
            search: async () => ['src/app.ts', 'src/util.ts'],
            rename: async (from: string, to: string) => {
                renames.push({ from, to });
                const parent = from.slice(0, from.lastIndexOf('/'));
                const name = from.slice(from.lastIndexOf('/') + 1);
                tree[parent] = (tree[parent] || []).map(entry => entry.name === name
                    ? { ...entry, name: to.slice(to.lastIndexOf('/') + 1) }
                    : entry);
            }
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        const filterFocus: string[] = [];
        const rowFocus: string[] = [];
        const controls: string[] = [];
        const viewport = {
            clientHeight: 120,
            querySelectorAll: (selector: string) => selector.includes('.agent-web-workspace-results')
                ? component.filterResults.map(path => ({
                    getAttribute: (name: string) => name === 'data-workspace-filter-path' ? path : null,
                    focus: () => { filterFocus.push(path); },
                    scrollIntoView: () => undefined
                }))
                : component.rows.map(row => ({
                    getAttribute: (name: string) => name === 'data-workspace-path' ? row.path : null,
                    focus: () => { rowFocus.push(row.path); },
                    scrollIntoView: () => undefined
                })),
            querySelector: (selector: string) => selector.includes('data-workspace-action') && selector.includes('input')
                ? { focus: () => { controls.push(selector); }, scrollIntoView: () => undefined }
                : null
        };
        (component as any).fileTree = { viewport: { nativeElement: viewport } };
        const settle = async (): Promise<void> => {
            await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        };
        await component.onInit();
        component.rememberTreeFocus(component.rows[0]);
        component.treeFilter = 'app';
        await component.runTreeFilter();
        expect(component.filterResults).toEqual(['src/app.ts', 'src/util.ts']);

        const context = makeWorkspaceDragEvent({ clientX: 12, clientY: 24 });
        component.openFilterResultMenu('src/app.ts', context);
        expect([context.prevented, component.rowMenuOpen, component.rowMenuFromFilter]).toEqual([true, true, true]);
        expect([component.rowMenuPath, component.rowMenuDirectory, component.rowMenuX, component.rowMenuY])
            .toEqual(['src/app.ts', false, 12, 24]);
        expect(component.rowMenuItems.map(item => item.id)).toEqual(['open', 'edit', 'rename', 'move', 'delete', 'diff', 'mode-files', 'mode-changes', 'mode-trash', 'refresh', 'close']);
        component.rowMenuCloseAction('escape');
        await settle();
        expect(component.rowMenuOpen).toEqual(false);
        expect(component.treeFilter).toEqual('app');
        expect(component.treeFocusPath).toEqual('/ws/src');
        expect(filterFocus[filterFocus.length - 1]).toEqual('src/app.ts');

        const rect = { left: 30, top: 40, bottom: 56 };
        const keyboardMenu = makeWorkspaceDragEvent({
            key: 'F10', shiftKey: true,
            currentTarget: { getBoundingClientRect: () => rect }
        });
        component.onFilterResultKeydown('src/app.ts', keyboardMenu);
        expect([keyboardMenu.prevented, component.rowMenuOpen, component.rowMenuX, component.rowMenuY])
            .toEqual([true, true, 46, 56]);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'rename')!);
        await settle();
        expect([component.treeFilter, component.filterResults]).toEqual(['', []]);
        expect([component.renameOpen, component.actionTarget, component.actionDirectory]).toEqual([true, 'src/app.ts', false]);
        expect(controls.length).toBeGreaterThan(0);
        component.renamePath = '/ws/src/main.ts';
        await component.renameFile();
        expect(renames).toEqual([{ from: 'src/app.ts', to: '/ws/src/main.ts' }]);
        expect(component.renameOpen).toEqual(false);
        expect(component.rowTabIndex(component.rows[0], 0)).toEqual(0);

        component.treeFilter = 'app';
        await component.runTreeFilter();
        component.openFilterResultMenu('src/app.ts', makeWorkspaceDragEvent({ clientX: 8, clientY: 9 }));
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'open')!);
        await settle();
        expect(component.treeFilter).toEqual('');
        expect(component.selectedPath).toEqual('src/app.ts');
        expect(component.preview?.content).toEqual('content:src/app.ts');
    }

    @Test('drops stale filter results and falls back to loaded rows without search')
    async treeFilterGuard() {
        let release: (value: string[]) => void = () => { };
        const service: any = {
            list: async () => [{ name: 'app.ts', kind: 'file' }, { name: 'other.ts', kind: 'file' }],
            read: async (path: string) => ({ path, content: '', binary: false, truncated: false, size: 0, updatedAt: 1 }),
            search: () => new Promise<string[]>(resolve => { release = resolve; })
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.onInit();
        component.onTreeFilterInput({ target: { value: 'ap' } } as any);
        await Promise.resolve();
        component.clearTreeFilter();
        release(['stale.ts']);
        await Promise.resolve(); await Promise.resolve();
        expect(component.filterResults).toEqual([]);

        const local = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, {
            list: async () => [{ name: 'app.ts', kind: 'file' }, { name: 'other.ts', kind: 'file' }],
            read: async (path: string) => ({ path, content: '', binary: false, truncated: false, size: 0, updatedAt: 1 })
        } as any, host);
        await local.onInit();
        local.treeFilter = 'OTHER';
        await local.runTreeFilter();
        expect(local.filterResults).toEqual(['/ws/other.ts']);
    }

    @Test('offers row context actions and renames, moves and deletes directories')
    async rowContextActions() {
        const tree: Record<string, Array<{ name: string; kind: string }>> = {
            '/ws': [{ name: 'docs', kind: 'directory' }, { name: 'src', kind: 'directory' }],
            '/ws/docs': [],
            '/ws/src': [{ name: 'app.ts', kind: 'file' }]
        };
        const calls: Array<{ op: string; from?: string; to?: string }> = [];
        const removeEntry = (path: string): void => {
            const parent = path.slice(0, path.lastIndexOf('/'));
            const name = path.slice(path.lastIndexOf('/') + 1);
            tree[parent] = (tree[parent] || []).filter(entry => entry.name !== name);
            for (const key of Object.keys(tree)) {
                if (key === path || key.startsWith(`${path}/`)) delete tree[key];
            }
        };
        const host: any = { filesOpen: true, command: async () => true };
        const service: any = {
            list: async (directory: string) => tree[directory] || [],
            read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 }),
            rename: async (from: string, to: string) => {
                calls.push({ op: 'rename', from, to });
                const parent = from.slice(0, from.lastIndexOf('/'));
                const name = from.slice(from.lastIndexOf('/') + 1);
                const targetName = to.slice(to.lastIndexOf('/') + 1);
                tree[parent] = (tree[parent] || []).map(entry => entry.name === name ? { ...entry, name: targetName } : entry);
                tree[to] = tree[from] || [];
                delete tree[from];
            },
            move: async (from: string, to: string) => {
                calls.push({ op: 'move', from, to });
                const subtree: Record<string, Array<{ name: string; kind: string }>> = {};
                for (const key of Object.keys(tree)) {
                    if (key === from || key.startsWith(`${from}/`)) {
                        subtree[key] = tree[key];
                    }
                }
                removeEntry(from);
                const targetParent = to.slice(0, to.lastIndexOf('/'));
                const targetName = to.slice(to.lastIndexOf('/') + 1);
                tree[targetParent] = [...(tree[targetParent] || []), { name: targetName, kind: 'directory' }];
                for (const [key, value] of Object.entries(subtree)) {
                    tree[to + key.slice(from.length)] = value;
                }
            },
            remove: async (path: string) => {
                calls.push({ op: 'remove', from: path });
                removeEntry(path);
            }
        };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.onInit();
        const srcRow = component.rows.find(row => row.path === '/ws/src')!;
        await component.activate(srcRow);
        expect(component.expanded).toEqual(['/ws', '/ws/src']);
        let prevented = false;
        component.openRowMenu(component.rows.find(row => row.path === '/ws/src')!, { preventDefault: () => { prevented = true; }, clientX: 10, clientY: 20 } as any);
        expect(prevented).toEqual(true);
        expect(component.rowMenuOpen).toEqual(true);
        expect([component.rowMenuX, component.rowMenuY]).toEqual([10, 20]);
        expect(component.rowMenuItems.map(item => item.id)).toEqual(['newFile', 'newFolder', 'rename', 'move', 'delete', 'mode-files', 'mode-changes', 'mode-trash', 'refresh', 'close']);

        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'rename')!);
        expect(component.rowMenuOpen).toEqual(false);
        expect(component.actionTarget).toEqual('/ws/src');
        expect([component.actionDirectory, component.renameOpen]).toEqual([true, true]);
        component.renamePath = '/ws/source';
        await component.renameFile();
        expect(calls[0]).toEqual({ op: 'rename', from: '/ws/src', to: '/ws/source' });
        expect(component.expanded).toEqual(['/ws', '/ws/source']);
        expect(component.rows.some(row => row.path === '/ws/source' && row.expanded)).toEqual(true);
        expect(component.actionTarget).toEqual('');

        await component.activate(component.rows.find(row => row.path === '/ws/docs')!);
        component.openRowMenu(component.rows.find(row => row.path === '/ws/source')!, { preventDefault: () => undefined, clientX: 12, clientY: 24 } as any);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'move')!);
        expect([component.moveOpen, component.actionTarget]).toEqual([true, '/ws/source']);
        component.movePath = '/ws/docs/source';
        await component.moveFile();
        expect(calls[1]).toEqual({ op: 'move', from: '/ws/source', to: '/ws/docs/source' });
        expect(component.expanded).toContain('/ws/docs/source');
        expect(component.rows.map(row => row.path)).toEqual(['/ws/docs', '/ws/docs/source', '/ws/docs/source/app.ts']);

        component.selectedPaths = ['/ws/docs/source', '/ws/docs/source/app.ts', '/ws/docs/keep.ts'];
        component.openRowMenu(component.rows.find(row => row.path === '/ws/docs/source')!, { preventDefault: () => undefined, clientX: 14, clientY: 26 } as any);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'delete')!);
        expect(component.deleteConfirm).toEqual(true);
        expect([component.actionTarget, component.actionDirectory]).toEqual(['/ws/docs/source', true]);
        expect(calls.length).toEqual(2);
        await component.deleteFile();
        expect(calls[2]).toEqual({ op: 'remove', from: '/ws/docs/source' });
        expect(component.selectedPaths).toEqual(['/ws/docs/keep.ts']);
        expect(component.expanded).not.toContain('/ws/docs/source');
        expect(component.rows.map(row => row.path)).toEqual(['/ws/docs']);
        expect(component.deleteConfirm).toEqual(false);
        expect(component.actionTarget).toEqual('');
    }

    @Test('keeps an unrelated preview when a row context menu opens, cancels or deletes a file')
    async rowFileContextActions() {
        const tree: Record<string, Array<{ name: string; kind: string }>> = {
            '/ws': [{ name: 'a.ts', kind: 'file' }, { name: 'b.ts', kind: 'file' }]
        };
        const removed: string[] = [];
        const host: any = { filesOpen: true, command: async () => true };
        const service: any = {
            list: async (directory: string) => tree[directory] || [],
            read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 }),
            remove: async (path: string) => {
                removed.push(path);
                tree['/ws'] = tree['/ws'].filter(entry => entry.name !== path.slice(path.lastIndexOf('/') + 1));
            }
        };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.onInit();
        await component.activate(component.rows.find(row => row.path === '/ws/a.ts')!);
        expect(component.selectedPath).toEqual('/ws/a.ts');
        component.openRowMenu(component.rows.find(row => row.path === '/ws/b.ts')!, { preventDefault: () => undefined, clientX: 8, clientY: 9 } as any);
        expect(component.rowMenuItems.map(item => item.id)).toEqual(['open', 'edit', 'rename', 'move', 'delete', 'diff', 'mode-files', 'mode-changes', 'mode-trash', 'refresh', 'close']);
        expect(component.rowMenuItems.some(item => item.id === 'newFile' || item.id === 'newFolder')).toEqual(false);
        component.openRowMenu(component.rows.find(row => row.path === '/ws/b.ts')!, { preventDefault: () => undefined, clientX: 8, clientY: 9 } as any);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'delete')!);
        component.cancelRowAction();
        expect(component.deleteConfirm).toEqual(false);
        expect(component.actionTarget).toEqual('');
        component.openRowMenu(component.rows.find(row => row.path === '/ws/b.ts')!, { preventDefault: () => undefined, clientX: 8, clientY: 9 } as any);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'rename')!);
        expect(component.renameOpen).toEqual(true);
        component.cancelRowAction();
        expect(component.renameOpen).toEqual(false);
        component.openRowMenu(component.rows.find(row => row.path === '/ws/b.ts')!, { preventDefault: () => undefined, clientX: 8, clientY: 9 } as any);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'delete')!);
        await component.deleteFile();
        expect(removed).toEqual(['/ws/b.ts']);
        expect(component.rows.map(row => row.path)).toEqual(['/ws/a.ts']);
        expect(component.selectedPath).toEqual('/ws/a.ts');
        expect(component.preview?.content).toEqual('content:/ws/a.ts');
        component.openRowMenu(component.rows.find(row => row.path === '/ws/a.ts')!, { preventDefault: () => undefined, clientX: 8, clientY: 9 } as any);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'open')!);
        await Promise.resolve(); await Promise.resolve();
        expect(component.selectedPath).toEqual('/ws/a.ts');
    }

    @Test('creates files and folders from directory row menus and reveals them')
    async rowCreateActions() {
        const tree: Record<string, Array<{ name: string; kind: string }>> = {
            '/ws': [{ name: 'src', kind: 'directory' }],
            '/ws/src': [{ name: 'app.ts', kind: 'file' }]
        };
        const created: string[] = [];
        const folders: string[] = [];
        const service: any = {
            list: async (directory: string) => (tree[directory] || []).slice(),
            read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 }),
            create: async (path: string) => {
                created.push(path);
                const parent = path.slice(0, path.lastIndexOf('/'));
                tree[parent] = [...(tree[parent] || []), { name: path.slice(path.lastIndexOf('/') + 1), kind: 'file' }];
            },
            mkdir: async (path: string) => {
                folders.push(path);
                const parent = path.slice(0, path.lastIndexOf('/'));
                tree[parent] = [...(tree[parent] || []), { name: path.slice(path.lastIndexOf('/') + 1), kind: 'directory' }];
                tree[path] = [];
            }
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        const focused: number[] = [];
        const scrolled: string[] = [];
        const viewport = {
            clientHeight: 320,
            querySelector: (selector: string) => selector.includes('data-workspace-create')
                ? { focus: () => { focused.push(1); } }
                : null,
            querySelectorAll: () => component.rows.map(row => ({
                getAttribute: (name: string) => name === 'data-workspace-path' ? row.path : null,
                focus: () => undefined,
                scrollIntoView: () => { scrolled.push(row.path); }
            }))
        };
        (component as any).fileTree = { viewport: { nativeElement: viewport } };
        const settle = async (): Promise<void> => {
            await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        };
        await component.onInit();
        const srcRow = component.rows.find(row => row.path === '/ws/src')!;
        component.openRowMenu(srcRow, { preventDefault: () => undefined, clientX: 20, clientY: 30 } as any);
        expect(component.rowMenuItems.map(item => item.id)).toEqual(['newFile', 'newFolder', 'rename', 'move', 'delete', 'mode-files', 'mode-changes', 'mode-trash', 'refresh', 'close']);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'newFile')!);
        expect([component.rowMenuOpen, component.createOpen, component.createKind, component.createPath])
            .toEqual([false, true, 'file', '/ws/src/']);
        await settle();
        expect(focused.length).toEqual(1);

        component.createPath = '/ws/src/new.ts';
        await component.submitCreate();
        await settle();
        expect(created).toEqual(['/ws/src/new.ts']);
        expect(component.createOpen).toEqual(false);
        expect(component.expanded).toContain('/ws/src');
        expect(component.rows.some(row => row.path === '/ws/src/new.ts')).toEqual(true);
        expect(component.selectedPath).toEqual('/ws/src/new.ts');
        expect(scrolled).toContain('/ws/src/new.ts');

        component.openRowMenu(component.rows.find(row => row.path === '/ws/src')!, { preventDefault: () => undefined, clientX: 22, clientY: 32 } as any);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'newFolder')!);
        expect([component.createOpen, component.createKind, component.createPath]).toEqual([true, 'folder', '/ws/src/']);
        component.createPath = '/ws/src/components';
        await component.submitCreate();
        await settle();
        expect(folders).toEqual(['/ws/src/components']);
        expect(component.rows.some(row => row.path === '/ws/src/components')).toEqual(true);
        expect(scrolled).toContain('/ws/src/components');
        expect(component.selectedPath).toEqual('/ws/src/new.ts');

        component.treeFilter = 'app';
        component.filterResults = ['src/app.ts'];
        component.openCreate('file');
        expect([component.treeFilter, component.filterResults, component.createOpen, component.createKind, component.createPath])
            .toEqual(['', [], true, 'file', '']);
        component.cancelCreate();
    }

    @Test('moves rows by drag and drop and remaps the open preview')
    async treeDragAndDrop() {
        const tree: Record<string, WorkspaceTestEntry[]> = {
            '/ws': [
                { name: 'docs', kind: 'directory' },
                { name: 'src', kind: 'directory' },
                { name: 'root.ts', kind: 'file' }
            ],
            '/ws/docs': [{ name: 'guide.md', kind: 'file' }],
            '/ws/src': [
                { name: 'app.ts', kind: 'file' },
                { name: 'util.ts', kind: 'file' },
                { name: 'deep', kind: 'directory' }
            ],
            '/ws/src/deep': [{ name: 'nested.ts', kind: 'file' }]
        };
        const moved: Array<{ from: string; to: string }> = [];
        const service: any = {
            list: async (directory: string) => (tree[directory] || []).slice(),
            read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 }),
            move: async (from: string, to: string) => {
                moved.push({ from, to });
                moveWorkspaceTestEntry(tree, from, to);
            }
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        const viewport = {
            clientHeight: 320,
            querySelectorAll: () => component.rows.map(row => ({
                getAttribute: (name: string) => name === 'data-workspace-path' ? row.path : null,
                focus: () => undefined,
                scrollIntoView: () => undefined
            }))
        };
        (component as any).fileTree = { viewport: { nativeElement: viewport } };
        await component.onInit();
        await component.activate(component.rows.find(row => row.path === '/ws/src')!);
        await component.activate(component.rows.find(row => row.path === '/ws/docs')!);
        const appRow = component.rows.find(row => row.path === '/ws/src/app.ts')!;
        await component.activate(appRow);
        expect(component.preview?.content).toEqual('content:/ws/src/app.ts');

        const start = makeWorkspaceDragEvent();
        component.onRowDragStart(appRow, start);
        expect(start.dataTransfer.effectAllowed).toEqual('move');
        expect(start.dataTransfer.data['text/plain']).toEqual('/ws/src/app.ts');
        expect(component.draggingPaths).toEqual(['/ws/src/app.ts']);
        expect(component.selectedPaths).toEqual(['/ws/src/app.ts']);
        expect(component.rowClass(appRow)).toContain('is-dragging');

        const fileOver = makeWorkspaceDragEvent();
        component.onRowDragOver(component.rows.find(row => row.path === '/ws/root.ts')!, fileOver);
        expect(fileOver.prevented).toEqual(false);
        expect(component.dropTargetPath).toEqual('');

        const docsRow = component.rows.find(row => row.path === '/ws/docs')!;
        const dirOver = makeWorkspaceDragEvent();
        component.onRowDragOver(docsRow, dirOver);
        expect([dirOver.prevented, dirOver.stopped, dirOver.dataTransfer.dropEffect]).toEqual([true, true, 'move']);
        expect(component.dropTargetPath).toEqual('/ws/docs');
        expect(component.rowClass(docsRow)).toContain('is-drop-target');

        const drop = makeWorkspaceDragEvent();
        await component.onRowDrop(docsRow, drop);
        expect([drop.prevented, drop.stopped]).toEqual([true, true]);
        expect(moved).toEqual([{ from: '/ws/src/app.ts', to: '/ws/docs/app.ts' }]);
        expect(component.draggingPaths).toEqual([]);
        expect(component.dropTargetPath).toEqual('');
        expect(component.expanded).toContain('/ws/docs');
        expect(component.rows.some(row => row.path === '/ws/docs/app.ts')).toEqual(true);
        expect(component.selectedPath).toEqual('/ws/docs/app.ts');
        expect(component.preview?.content).toEqual('content:/ws/docs/app.ts');

        const movedRow = component.rows.find(row => row.path === '/ws/docs/app.ts')!;
        component.onRowDragStart(movedRow, makeWorkspaceDragEvent());
        const sameDirOver = makeWorkspaceDragEvent();
        component.onRowDragOver(docsRow, sameDirOver);
        expect(sameDirOver.prevented).toEqual(false);
        expect(component.dropTargetPath).toEqual('');
        await component.onRowDrop(docsRow, makeWorkspaceDragEvent());
        expect(moved).toEqual([{ from: '/ws/src/app.ts', to: '/ws/docs/app.ts' }]);

        const guideRow = component.rows.find(row => row.path === '/ws/docs/guide.md')!;
        component.onRowDragStart(guideRow, makeWorkspaceDragEvent());
        const group = {};
        const rootOver = makeWorkspaceDragEvent({ target: group, currentTarget: group });
        component.onRootDragOver(rootOver);
        expect(rootOver.prevented).toEqual(true);
        expect(component.dropTargetPath).toEqual('/ws');
        await component.onRootDrop(makeWorkspaceDragEvent({ target: group, currentTarget: group }));
        expect(moved[1]).toEqual({ from: '/ws/docs/guide.md', to: '/ws/guide.md' });
        expect(component.rows.some(row => row.path === '/ws/guide.md')).toEqual(true);
        expect(component.rowClass(component.rows.find(row => row.path === '/ws/guide.md')!)).toEqual('is-file');
    }

    @Test('dedupes nested drag selections and keeps failed items after a partial move')
    async treeDragValidation() {
        const tree: Record<string, WorkspaceTestEntry[]> = {
            '/ws': [
                { name: 'docs', kind: 'directory' },
                { name: 'src', kind: 'directory' },
                { name: 'target', kind: 'directory' },
                { name: 'root.ts', kind: 'file' }
            ],
            '/ws/docs': [],
            '/ws/target': [],
            '/ws/src': [
                { name: 'deep', kind: 'directory' },
                { name: 'app.ts', kind: 'file' },
                { name: 'util.ts', kind: 'file' }
            ],
            '/ws/src/deep': [{ name: 'nested.ts', kind: 'file' }]
        };
        const moved: Array<{ from: string; to: string }> = [];
        let failPath = '';
        const service: any = {
            list: async (directory: string) => (tree[directory] || []).slice(),
            read: async (path: string) => ({ path, content: '', binary: false, truncated: false, size: 0, updatedAt: 1 }),
            move: async (from: string, to: string) => {
                moved.push({ from, to });
                if (from === failPath) throw new Error('move denied');
                moveWorkspaceTestEntry(tree, from, to);
            }
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        const viewport = {
            clientHeight: 320,
            querySelectorAll: () => component.rows.map(row => ({
                getAttribute: (name: string) => name === 'data-workspace-path' ? row.path : null,
                focus: () => undefined,
                scrollIntoView: () => undefined
            }))
        };
        (component as any).fileTree = { viewport: { nativeElement: viewport } };
        await component.onInit();
        await component.activate(component.rows.find(row => row.path === '/ws/src')!);
        component.selectedPaths = ['/ws/src', '/ws/src/app.ts'];
        const srcRow = component.rows.find(row => row.path === '/ws/src')!;
        component.onRowDragStart(srcRow, makeWorkspaceDragEvent());
        expect(component.draggingPaths).toEqual(['/ws/src', '/ws/src/app.ts']);

        const deepRow = component.rows.find(row => row.path === '/ws/src/deep')!;
        const descendantOver = makeWorkspaceDragEvent();
        component.onRowDragOver(deepRow, descendantOver);
        expect(descendantOver.prevented).toEqual(false);
        expect(component.dropTargetPath).toEqual('');

        const docsRow = component.rows.find(row => row.path === '/ws/docs')!;
        await component.onRowDrop(docsRow, makeWorkspaceDragEvent());
        expect(moved).toEqual([{ from: '/ws/src', to: '/ws/docs/src' }]);
        expect(component.selectedPaths).toEqual([]);
        expect(component.expanded).toContain('/ws/docs');
        expect(component.expanded).toContain('/ws/docs/src');
        const utilRow = component.rows.find(row => row.path === '/ws/docs/src/util.ts')!;
        const appRow = component.rows.find(row => row.path === '/ws/docs/src/app.ts')!;
        component.selectedPaths = ['/ws/docs/src/util.ts', '/ws/docs/src/app.ts'];
        failPath = '/ws/docs/src/app.ts';
        component.onRowDragStart(utilRow, makeWorkspaceDragEvent());
        await component.onRowDrop(component.rows.find(row => row.path === '/ws/target')!, makeWorkspaceDragEvent());
        expect(moved[moved.length - 1]).toEqual({ from: '/ws/docs/src/app.ts', to: '/ws/target/app.ts' });
        expect(component.selectedPaths).toEqual(['/ws/docs/src/app.ts']);
        expect(component.error).toContain('move denied');
        expect(component.expanded).toContain('/ws/target');
        expect(component.rows.some(row => row.path === '/ws/target/util.ts')).toEqual(true);
        expect(component.rows.some(row => row.path === '/ws/docs/src/app.ts')).toEqual(true);

        const before = component.draggingPaths.length;
        const checkboxStart = makeWorkspaceDragEvent({ target: { closest: () => ({}) } });
        component.onRowDragStart(component.rows.find(row => row.path === '/ws/target/util.ts')!, checkboxStart);
        expect(checkboxStart.prevented).toEqual(true);
        expect(component.draggingPaths.length).toEqual(before);
    }

    @Test('navigates tree rows with keyboard shortcuts and roving tab stops')
    async treeKeyboardNavigation() {
        const tree: Record<string, Array<{ name: string; kind: string }>> = {
            '/ws': [{ name: 'src', kind: 'directory' }, { name: 'README.md', kind: 'file' }],
            '/ws/src': [{ name: 'app.ts', kind: 'file' }, { name: 'util.ts', kind: 'file' }]
        };
        const service: any = {
            list: async (directory: string) => tree[directory] || [],
            read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 })
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.onInit();
        await component.activate(component.rows.find(row => row.path === '/ws/src')!);
        expect(component.rows.map(row => row.path)).toEqual(['/ws/src', '/ws/src/app.ts', '/ws/src/util.ts', '/ws/README.md']);
        expect(component.rows.map(row => row.depth)).toEqual([0, 1, 1, 0]);
        const focused: string[] = [];
        const controls: string[] = [];
        const viewport = {
            clientHeight: 78,
            querySelectorAll: () => component.rows.map(row => ({
                getAttribute: (name: string) => name === 'data-workspace-path' ? row.path : null,
                focus: () => { focused.push(row.path); },
                scrollIntoView: () => undefined
            })),
            querySelector: (selector: string) => selector.includes('input') || selector.includes('.is-danger')
                ? { focus: () => { controls.push(selector); } }
                : null
        };
        (component as any).fileTree = { viewport: { nativeElement: viewport } };
        const indexOf = (path: string): number => component.rows.findIndex(row => row.path === path);
        const key = (path: string, name: string, extra: Record<string, unknown> = {}) => {
            const event = {
                key: name,
                prevented: false,
                stopped: false,
                preventDefault: () => { event.prevented = true; },
                stopPropagation: () => { event.stopped = true; },
                ...extra
            };
            component.onRowKeydown(component.rows[indexOf(path)]!, event);
            return event;
        };
        const settle = async (): Promise<void> => {
            await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        };

        expect(component.rowTabIndex(component.rows[0], 0)).toEqual(0);
        expect(component.rowTabIndex(component.rows[1], 1)).toEqual(-1);
        component.rememberTreeFocus(component.rows[0]);
        expect(component.rowTabIndex(component.rows[0], 0)).toEqual(0);
        expect(component.rowTabIndex(component.rows[1], 1)).toEqual(-1);

        const down = key('/ws/src', 'ArrowDown');
        expect([down.prevented, down.stopped]).toEqual([true, true]);
        await settle();
        expect(focused).toEqual(['/ws/src/app.ts']);
        key('/ws/src/app.ts', 'End');
        await settle();
        expect(focused[focused.length - 1]).toEqual('/ws/README.md');
        key('/ws/README.md', 'Home');
        await settle();
        expect(focused[focused.length - 1]).toEqual('/ws/src');
        key('/ws/src', 'PageDown');
        await settle();
        expect(focused[focused.length - 1]).toEqual('/ws/src/util.ts');

        key('/ws/src', 'ArrowRight');
        await settle();
        expect(focused[focused.length - 1]).toEqual('/ws/src/app.ts');
        key('/ws/src/app.ts', 'ArrowLeft');
        await settle();
        expect(focused[focused.length - 1]).toEqual('/ws/src');
        key('/ws/src', 'ArrowLeft');
        expect(component.expanded).not.toContain('/ws/src');
        expect(component.rows.map(row => row.path)).toEqual(['/ws/src', '/ws/README.md']);
        key('/ws/src', 'ArrowRight');
        expect(component.expanded).toContain('/ws/src');
        key('/ws/src', 'ArrowRight');
        await settle();
        expect(focused[focused.length - 1]).toEqual('/ws/src/app.ts');

        // Tree type-ahead jumps to the next visible row whose name starts with the key.
        key('/ws/src/app.ts', 'u');
        await settle();
        expect(focused[focused.length - 1]).toEqual('/ws/src/util.ts');
        key('/ws/src/util.ts', 'r');
        await settle();
        expect(focused[focused.length - 1]).toEqual('/ws/README.md');
        key('/ws/README.md', 's');
        await settle();
        expect(focused[focused.length - 1]).toEqual('/ws/src');
        const beforeMiss = focused.length;
        key('/ws/src', 'z');
        await settle();
        expect(focused.length).toEqual(beforeMiss);
        key('/ws/src', 'r', { target: {}, currentTarget: {} });
        await settle();
        expect(focused.length).toEqual(beforeMiss);
        key('/ws/src', 'r');
        await settle();
        expect(focused[focused.length - 1]).toEqual('/ws/README.md');
        component.resetTreeState();
        const beforeReset = focused.length;
        // Without clearing the buffered "r", typing "e" would form "re" and
        // refocus README.md instead of treating it as a fresh no-match search.
        key('/ws/README.md', 'e');
        await settle();
        expect(focused.length).toEqual(beforeReset);

        const menu = key('/ws/src', 'ContextMenu', {
            currentTarget: { getBoundingClientRect: () => ({ left: 30, top: 40, bottom: 56 }) }
        });
        expect([menu.prevented, menu.stopped]).toEqual([true, true]);
        expect(component.rowMenuOpen).toEqual(true);
        expect([component.rowMenuX, component.rowMenuY]).toEqual([46, 56]);
        expect(component.rowMenuItems.map(item => item.id)).toEqual(['newFile', 'newFolder', 'rename', 'move', 'delete', 'mode-files', 'mode-changes', 'mode-trash', 'refresh', 'close']);
        component.rowMenuCloseAction('escape');
        await settle();
        expect(component.rowMenuOpen).toEqual(false);
        expect(focused[focused.length - 1]).toEqual('/ws/src');

        component.onRowKeydown(component.rows[indexOf('/ws/src/app.ts')]!, {
            key: 'F10', shiftKey: true,
            preventDefault: () => undefined, stopPropagation: () => undefined
        } as any);
        expect(component.rowMenuItems.map(item => item.id)).toEqual(['open', 'edit', 'rename', 'move', 'delete', 'diff', 'mode-files', 'mode-changes', 'mode-trash', 'refresh', 'close']);
        component.selectRowMenu(component.rowMenuItems.find(item => item.id === 'rename')!);
        await settle();
        expect([component.renameOpen, component.actionTarget]).toEqual([true, '/ws/src/app.ts']);
        expect(controls.some(entry => entry.includes('input'))).toEqual(true);
    }

    @Test('builds a lazy tree and opens file previews')
    async tree() {
        const entries: Record<string, Array<{ name: string; kind: string }>> = {
            '/ws': [{ name: 'src', kind: 'directory' }, { name: 'README.md', kind: 'file' }],
            '/ws/src': [{ name: 'app.ts', kind: 'file' }]
        };
        const host: any = { filesOpen: true, command: async () => true };
        const service: any = {
            list: async (directory: string) => entries[directory] || [],
            read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 }),
            write: async (path: string, content: string) => { host.written = { path, content }; },
            diff: async (staged = false) => { host.diffStaged = staged; return ({ available: true, staged, text: '', files: [
                { path: 'src/app.ts', status: 'modified', additions: 2, deletions: 1, diff: '@@ -1 +1 @@\n-old\n+new' }
            ] }); },
            create: async (path: string) => { host.created = path; },
            mkdir: async (path: string) => { host.mkdir = path; },
            rename: async (from: string, to: string) => { host.renamed = { from, to }; },
            remove: async (path: string) => { host.removed = path; },
            revertHunk: async (path: string, hunk: string) => { host.reverted = { path, hunk }; },
            stageHunk: async (path: string, hunk: string) => { host.staged = { path, hunk }; },
            unstageHunk: async (path: string, hunk: string) => { host.unstaged = { path, hunk }; },
            stageFile: async (path: string) => { host.stagedFile = path; },
            unstageFile: async (path: string) => { host.unstagedFile = path; },
            commit: async (message: string) => { host.committed = message; return { hash: 'abc123', summary: message }; }
        };
        const config: any = { workspace: '/ws' };
        const component = new AgentWebWorkspaceFilesComponent(config, service, host);
        await component.onInit();
        expect(component.rows.map(row => row.path)).toEqual(['/ws/src', '/ws/README.md']);
        await component.activate(component.rows[0]);
        expect(component.expanded).toEqual(['/ws', '/ws/src']);
        expect(component.rows.map(row => row.path)).toEqual(['/ws/src', '/ws/src/app.ts', '/ws/README.md']);
        await component.activate(component.rows[1]);
        expect(component.selectedPath).toEqual('/ws/src/app.ts');
        expect(component.preview?.content).toEqual('content:/ws/src/app.ts');
        expect(component.displayPath('/ws/src/app.ts')).toEqual('src/app.ts');
        component.startEdit();
        expect(component.editing).toEqual(true);
        expect(component.draft).toEqual('content:/ws/src/app.ts');
        component.updateDraft({ target: { value: 'changed' } } as any);
        await component.save();
        expect(host.written).toEqual({ path: '/ws/src/app.ts', content: 'changed' });
        expect(component.editing).toEqual(false);
        const fakeTree = { scrollTop: 0 };
        (component as any).fileTree = fakeTree;
        component.onTreeScroll([40, 0] as any);
        component.setMode('changes');
        await Promise.resolve(); await Promise.resolve();
        expect(fakeTree.scrollTop).toEqual(0);
        component.setMode('files');
        await Promise.resolve(); await Promise.resolve();
        expect(fakeTree.scrollTop).toEqual(40);
        component.setMode('changes');
        await component.loadChanges();

        expect(component.changeFiles.map(change => change.path)).toEqual(['src/app.ts']);
        component.selectChange(component.changeFiles[0]);
        expect(component.diffLines.map(line => line.tone)).toEqual(['hunk', 'del', 'add']);
        const hunkKey = component.diffRows[0].hunk;
        expect(component.visibleDiffRows.length).toEqual(component.diffRows.length);
        component.toggleHunkFold(hunkKey);
        expect(component.visibleDiffRows.length).toEqual(1);
        component.toggleHunkFold(hunkKey);
        expect(component.visibleDiffRows.length).toEqual(component.diffRows.length);
        component.setDiffStaged(true);
        await component.loadChanges();
        expect(host.diffStaged).toEqual(true);
        const hunk = component.diffRows.find(row => row.hunkHeader)?.hunk || '';
        component.requestRevert(hunk);
        expect(component.pendingRevertHunk).toEqual(hunk);
        await component.revertHunk(hunk);
        expect(host.reverted).toEqual({ path: 'src/app.ts', hunk });
        await component.applyHunk(hunk);
        expect(host.unstaged).toEqual({ path: 'src/app.ts', hunk });
        component.setDiffStaged(false);
        await component.loadChanges();
        await component.applyHunk(hunk);
        expect(host.staged).toEqual({ path: 'src/app.ts', hunk });
        await component.stageSelectedFile();
        expect(host.stagedFile).toEqual('src/app.ts');
        await component.unstageSelectedFile();
        expect(host.unstagedFile).toEqual('src/app.ts');
        component.openSelectedFile();
        expect(component.mode).toEqual('files');
        component.commitMessage = 'update files';
        await component.commitChanges();
        expect(host.committed).toEqual('update files');
        expect(component.commitResult).toContain('abc123');
        component.createPath = 'created.ts';
        await component.createFile();
        expect(host.created).toEqual('created.ts');
        component.openCreate('folder');
        component.createPath = 'components';
        await component.submitCreate();
        expect(host.mkdir).toEqual('components');
        component.renamePath = '/ws/src/renamed.ts';
        await component.renameFile();
        expect(host.renamed).toEqual({ from: 'created.ts', to: '/ws/src/renamed.ts' });
        component.requestDelete();
        expect(component.deleteConfirm).toEqual(true);
        await component.deleteFile();
        expect(host.removed).toEqual('/ws/src/renamed.ts');
        component.close();
        expect(host.filesOpen).toEqual(false);
    }
    @Test('keeps multiple opened files in editor tabs and preserves per-file drafts')
    async editorTabs() {
        const written: Array<{ path: string; content: string }> = [];
        const service: any = {
            list: async () => [
                { name: 'a.ts', kind: 'file' },
                { name: 'b.ts', kind: 'file' },
                { name: 'c.ts', kind: 'file' }
            ],
            read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 }),
            write: async (path: string, content: string) => { written.push({ path, content }); }
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.onInit();
        const settle = async (): Promise<void> => {
            await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 0));
        };

        await component.openFile('/ws/a.ts');
        await component.openFile('/ws/b.ts');
        expect(component.openPaths).toEqual(['/ws/a.ts', '/ws/b.ts']);
        expect(component.openTabs.map(tab => [tab.label, tab.active, tab.dirty])).toEqual([
            ['a.ts', false, false],
            ['b.ts', true, false]
        ]);

        component.startEdit();
        component.updateDraft('b draft');
        expect(component.openTabs[1].dirty).toEqual(true);
        await component.openFile('/ws/c.ts');
        expect(component.openTabs.map(tab => [tab.label, tab.active, tab.dirty])).toEqual([
            ['a.ts', false, false],
            ['b.ts', false, true],
            ['c.ts', true, false]
        ]);
        await component.openFile('/ws/b.ts');
        expect([component.selectedPath, component.editing, component.draft]).toEqual(['/ws/b.ts', true, 'b draft']);
        component.cancelEdit();
        expect(component.openTabs[1].dirty).toEqual(false);
        component.startEdit();
        component.updateDraft('b saved');
        await component.save();
        expect(written).toEqual([{ path: '/ws/b.ts', content: 'b saved' }]);
        expect(component.openTabs[1].dirty).toEqual(false);
        expect(component.preview?.content).toEqual('content:/ws/b.ts');

        component.selectEditorTab('/ws/a.ts');
        await settle();
        expect(component.selectedPath).toEqual('/ws/a.ts');
        const focused: string[] = [];
        const tablist = {
            querySelectorAll: () => ['/ws/b.ts'].map(path => ({
                getAttribute: (name: string) => name === 'data-workspace-editor-tab' ? path : null,
                focus: () => { focused.push(path); }
            }))
        };
        const keyEvent: any = {
            key: 'ArrowRight', prevented: false, stopped: false,
            preventDefault: () => { keyEvent.prevented = true; },
            stopPropagation: () => { keyEvent.stopped = true; },
            currentTarget: { closest: () => tablist }
        };
        component.onEditorTabKeydown('/ws/a.ts', keyEvent);
        await settle();
        expect([keyEvent.prevented, keyEvent.stopped, component.selectedPath, focused])
            .toEqual([true, true, '/ws/b.ts', ['/ws/b.ts']]);

        component.closeEditorTab('/ws/a.ts');
        expect(component.openPaths).toEqual(['/ws/b.ts', '/ws/c.ts']);
        expect(component.selectedPath).toEqual('/ws/b.ts');
        component.closeEditorTab('/ws/b.ts');
        await settle();
        expect(component.selectedPath).toEqual('/ws/c.ts');
        expect(component.preview?.content).toEqual('content:/ws/c.ts');
        component.closeEditorTab('/ws/c.ts');
        await settle();
        expect(component.selectedPath).toEqual('');
        expect(component.preview).toEqual(undefined);
        expect(component.openTabs).toEqual([]);
    }

    @Test('remaps open editor tabs on rename/move and picks a neighbor after deleting the active tab')
    async editorTabMutations() {
        let files = ['/ws/a.ts', '/ws/b.ts', '/ws/c.ts'];
        const calls: Array<{ op: string; from?: string; to?: string; path?: string }> = [];
        const tree: Record<string, Array<{ name: string; kind: string }>> = {
            '/ws': [{ name: 'docs', kind: 'directory' }, { name: 'a.ts', kind: 'file' }, { name: 'b.ts', kind: 'file' }, { name: 'c.ts', kind: 'file' }],
            '/ws/docs': [{ name: 'x.ts', kind: 'file' }]
        };
        const service: any = {
            list: async (directory: string) => (tree[directory] || []).slice(),
            read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 }),
            rename: async (from: string, to: string) => {
                calls.push({ op: 'rename', from, to });
                files = files.map(path => path === from ? to : path);
                if (tree[from]) {
                    tree[to] = tree[from];
                    delete tree[from];
                }
            },
            move: async (from: string, to: string) => {
                calls.push({ op: 'move', from, to });
                files = files.map(path => path === from ? to : path);
            },
            remove: async (path: string) => {
                calls.push({ op: 'remove', path });
                files = files.filter(item => item !== path);
            }
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.onInit();
        const settle = async (): Promise<void> => {
            await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 0));
        };
        await component.openFile('/ws/a.ts');
        await component.openFile('/ws/b.ts');
        await component.openFile('/ws/c.ts');

        component.openRename('/ws/a.ts');
        component.renamePath = '/ws/d.ts';
        await component.renameFile();
        expect(component.openPaths).toEqual(['/ws/d.ts', '/ws/b.ts', '/ws/c.ts']);
        expect(component.selectedPath).toEqual('/ws/c.ts');
        expect(component.preview?.content).toEqual('content:/ws/c.ts');

        component.openMove('/ws/c.ts');
        component.movePath = '/ws/sub/c.ts';
        await component.moveFile();
        expect(component.openPaths).toEqual(['/ws/d.ts', '/ws/b.ts', '/ws/sub/c.ts']);
        expect(component.selectedPath).toEqual('/ws/sub/c.ts');
        expect(component.preview?.content).toEqual('content:/ws/sub/c.ts');

        component.actionTarget = '/ws/sub/c.ts';
        component.deleteConfirm = true;
        await component.deleteFile();
        expect(component.openPaths).toEqual(['/ws/d.ts', '/ws/b.ts']);
        expect(component.selectedPath).toEqual('/ws/b.ts');
        expect(component.preview?.content).toEqual('content:/ws/b.ts');

        await component.openFile('/ws/docs/x.ts');
        component.startEdit();
        component.updateDraft('x draft');
        component.openRename('/ws/docs', true);
        component.renamePath = '/ws/notes';
        await component.renameFile();
        await settle();
        expect(calls[calls.length - 1]).toEqual({ op: 'rename', from: '/ws/docs', to: '/ws/notes' });
        expect(component.openPaths).toEqual(['/ws/d.ts', '/ws/b.ts', '/ws/notes/x.ts']);
        expect(component.selectedPath).toEqual('/ws/notes/x.ts');
        expect([component.editing, component.draft]).toEqual([true, 'x draft']);
        expect(component.preview?.content).toEqual('content:/ws/notes/x.ts');
    }

    @Test('guards closing dirty workspace editor tabs with save, discard and cancel')
    async dirtyCloseGuard() {
        const writes: Array<{ path: string; content: string; updatedAt?: number }> = [];
        let failNextWrite = false;
        const service: any = {
            list: async () => [
                { name: 'a.ts', kind: 'file' },
                { name: 'b.ts', kind: 'file' },
                { name: 'c.ts', kind: 'file' }
            ],
            read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 }),
            write: async (path: string, content: string, updatedAt?: number) => {
                if (failNextWrite) {
                    failNextWrite = false;
                    throw new Error('write failed');
                }
                writes.push({ path, content, updatedAt });
            }
        };
        const host: any = { filesOpen: true, command: async () => true };
        const component = new AgentWebWorkspaceFilesComponent({ workspace: '/ws' } as any, service, host);
        await component.onInit();
        const settle = async (): Promise<void> => {
            await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 0));
        };
        await component.openFile('/ws/a.ts');
        await component.openFile('/ws/b.ts');
        await component.openFile('/ws/a.ts');

        component.startEdit();
        component.updateDraft('a dirty');
        component.requestCloseEditorTab('/ws/a.ts');
        expect(component.pendingClosePath).toEqual('/ws/a.ts');
        expect(component.pendingCloseLabel).toEqual('a.ts');
        expect(component.openPaths).toEqual(['/ws/a.ts', '/ws/b.ts']);
        expect(component.openTabs[0].dirty).toEqual(true);
        component.cancelCloseEditorTab();
        expect(component.pendingClosePath).toEqual('');
        expect([component.editing, component.draft]).toEqual([true, 'a dirty']);

        component.requestCloseEditorTab('/ws/a.ts');
        await component.saveAndCloseEditorTab();
        await settle();
        expect(writes).toEqual([{ path: '/ws/a.ts', content: 'a dirty', updatedAt: 1 }]);
        expect(component.pendingClosePath).toEqual('');
        expect(component.openPaths).toEqual(['/ws/b.ts']);
        expect(component.selectedPath).toEqual('/ws/b.ts');
        expect(component.preview?.content).toEqual('content:/ws/b.ts');

        component.startEdit();
        component.updateDraft('b dirty');
        await component.openFile('/ws/c.ts');
        expect(component.openTabs[0].dirty).toEqual(true);
        component.requestCloseEditorTab('/ws/b.ts');
        expect(component.pendingClosePath).toEqual('/ws/b.ts');
        component.confirmDiscardCloseEditorTab();
        expect(component.pendingClosePath).toEqual('');
        expect(component.openPaths).toEqual(['/ws/c.ts']);
        expect(component.selectedPath).toEqual('/ws/c.ts');

        await component.openFile('/ws/b.ts');
        component.startEdit();
        component.updateDraft('b saved');
        await component.openFile('/ws/c.ts');
        component.requestCloseEditorTab('/ws/b.ts');
        await component.saveAndCloseEditorTab();
        expect(writes[writes.length - 1]).toEqual({ path: '/ws/b.ts', content: 'b saved', updatedAt: 1 });
        expect(component.openPaths).toEqual(['/ws/c.ts']);
        expect(component.selectedPath).toEqual('/ws/c.ts');

        component.startEdit();
        component.updateDraft('c dirty');
        failNextWrite = true;
        component.requestCloseEditorTab('/ws/c.ts');
        await component.saveAndCloseEditorTab();
        expect(component.error).toEqual('write failed');
        expect(component.pendingClosePath).toEqual('/ws/c.ts');
        expect(component.openPaths).toEqual(['/ws/c.ts']);
        expect([component.editing, component.draft]).toEqual([true, 'c dirty']);
        component.cancelCloseEditorTab();
        component.requestCloseEditorTab('/ws/c.ts');
        await component.saveAndCloseEditorTab();
        await settle();
        expect(writes[writes.length - 1]).toEqual({ path: '/ws/c.ts', content: 'c dirty', updatedAt: 1 });
        expect(component.pendingClosePath).toEqual('');
        expect(component.openPaths).toEqual([]);
        expect(component.selectedPath).toEqual('');
        expect(component.preview).toEqual(undefined);

        await component.openFile('/ws/a.ts');
        component.requestCloseEditorTab('/ws/a.ts');
        expect(component.pendingClosePath).toEqual('');
        expect(component.openPaths).toEqual([]);
    }

    @Test('restores workspace editor tabs from ui.json and persists tab changes as relative paths')
    async editorTabsPersistence() {
        const originalFetch = globalThis.fetch;
        const stored = new Map<string, any>([
            ['/ws', {
                version: 1,
                editorTabs: { openPaths: ['src/app.ts', 'README.md'], activePath: 'README.md' }
            }],
            ['/other', {
                version: 1,
                editorTabs: {
                    openPaths: ['docs/guide.md', '../escape.md', '/abs.md', 'docs/guide.md'],
                    activePath: '../escape.md'
                }
            }]
        ]);
        const saves: Array<{ workspace: string; data: any }> = [];
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            if (body.method === 'settings.store.get') {
                return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: stored.get(body.params.workspace) ?? null }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' }
                });
            }
            if (body.method === 'settings.store.set') {
                saves.push({ workspace: body.params.workspace, data: body.params.data });
                stored.set(body.params.workspace, { ...(stored.get(body.params.workspace) || {}), ...body.params.data });
                return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { written: true } }), { status: 200 });
            }
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { message: 'unsupported' } }), { status: 400 });
        }) as typeof fetch;
        const settle = async (): Promise<void> => {
            await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 0));
        };
        try {
            const service: any = {
                list: async (directory: string) => {
                    if (directory === '/ws') return [
                        { name: 'src', kind: 'directory' },
                        { name: 'README.md', kind: 'file' }
                    ];
                    if (directory === '/ws/src') return [{ name: 'app.ts', kind: 'file' }];
                    if (directory === '/other') return [{ name: 'docs', kind: 'directory' }];
                    if (directory === '/other/docs') return [{ name: 'guide.md', kind: 'file' }];
                    return [];
                },
                read: async (path: string) => ({
                    path, content: `content:${path}`, binary: false, truncated: false, size: 10, updatedAt: 1
                })
            };
            const host: any = { filesOpen: true, command: async () => true };
            const config: any = { baseUrl: 'http://127.0.0.1:3100', workspace: '/ws' };
            const component = new AgentWebWorkspaceFilesComponent(config, service, host);
            await component.onInit();
            await settle();
            expect(component.openTabs.map(tab => tab.path)).toEqual(['/ws/src/app.ts', '/ws/README.md']);
            expect(component.openTabs.map(tab => tab.active)).toEqual([false, true]);
            expect(component.selectedPath).toEqual('/ws/README.md');
            expect(component.preview?.content).toEqual('content:/ws/README.md');
            expect(saves).toEqual([]);

            await component.openFile('/ws/src/app.ts');
            await settle();
            expect(saves[saves.length - 1]).toEqual({
                workspace: '/ws',
                data: { editorTabs: { openPaths: ['src/app.ts', 'README.md'], activePath: 'src/app.ts' } }
            });

            component.closeEditorTab('/ws/README.md');
            await settle();
            expect(saves[saves.length - 1]).toEqual({
                workspace: '/ws',
                data: { editorTabs: { openPaths: ['src/app.ts'], activePath: 'src/app.ts' } }
            });

            // Switching workspace reloads that workspace's sanitized tabs instead of leaking /ws tabs.
            component.workspacePath = '/other';
            for (let attempt = 0; attempt < 40 && component.selectedPath !== '/other/docs/guide.md'; attempt++) {
                await settle();
            }
            expect(component.openPaths).toEqual(['/other/docs/guide.md']);
            expect(component.selectedPath).toEqual('/other/docs/guide.md');
            expect(component.preview?.content).toEqual('content:/other/docs/guide.md');
        } finally {
            globalThis.fetch = originalFetch;
        }
    }

}
