import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { Router } from '@tsdi/components/router';
import { AgentWebSessionPageComponent } from '../web/pages/session.page';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { AgentWebSessionCatalogService } from '../web-console/session-catalog';
import { AgentWebWorkspaceService } from '../web-console/workspace-service';
import { AGENT_WEB_CONFIG } from '../web-console/web-config';

const DOM_GLOBAL_KEYS = [
    'window', 'document', 'navigator', 'MutationObserver', 'requestAnimationFrame',
    'cancelAnimationFrame', 'getComputedStyle', 'HTMLElement', 'Element', 'Node',
    'Range', 'Selection', 'Text', 'MouseEvent', 'Event', 'KeyboardEvent', 'Window'
];

function installDomGlobals(dom: any): () => void {
    const saved: Array<[string, PropertyDescriptor | undefined]> = [];
    for (const key of DOM_GLOBAL_KEYS) {
        const value = key === 'window' ? dom.window : dom.window[key];
        if (value === undefined) continue;
        saved.push([key, Object.getOwnPropertyDescriptor(globalThis, key)]);
        try {
            Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
        } catch {
            (globalThis as any)[key] = value;
        }
    }
    return () => {
        for (const [key, descriptor] of saved) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else delete (globalThis as any)[key];
        }
    };
}

@Suite('web workspace drawer DOM')
export class WebWorkspaceDrawerDomTest {
    @Test('preserves tree expansion and active mode when the drawer closes and reopens')
    async preservesDrawerState() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:3100/server/eA/session/s1' });
        const previousFetch = globalThis.fetch;
        globalThis.fetch = (async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }), {
            status: 200, headers: { 'Content-Type': 'application/json' }
        })) as any;
        const tree: Record<string, Array<{ name: string; kind: 'file' | 'directory' }>> = {
            '/ws': [{ name: 'src', kind: 'directory' }, { name: 'README.md', kind: 'file' }],
            '/ws/src': [{ name: 'app.ts', kind: 'file' }]
        };
        let lastDiffStaged: boolean | undefined;
        const host: any = {
            filesOpen: false,
            workspaceFilesMounted: false,
            reviewOpen: false,
            terminalOpen: false,
            contextOpen: false,
            pendingFile: '',
            pendingFileLine: 0,
            reviewListeners: [] as Array<(open: boolean) => void>,
            mount: async () => undefined,
            dispose: async () => undefined,
            publishReview() {
                for (const listener of this.reviewListeners) listener(this.reviewOpen);
            },
            openReview() {
                this.filesOpen = false;
                this.terminalOpen = false;
                this.reviewOpen = true;
                this.publishReview();
            },
            closeReview() {
                this.reviewOpen = false;
                this.publishReview();
            },
            showWorkspaceFiles() {
                this.filesOpen = true;
                this.workspaceFilesMounted = true;
                this.reviewOpen = false;
                this.terminalOpen = false;
                this.publishReview();
            },
            closeWorkspaceFiles() {
                this.filesOpen = false;
                this.publishReview();
            },
            showTerminalWorkbench() {
                this.filesOpen = false;
                this.reviewOpen = false;
                this.terminalOpen = true;
                this.publishReview();
            },
            closeTerminal() {
                this.terminalOpen = false;
                this.publishReview();
            },
            showContextWorkbench() {
                this.filesOpen = false;
                this.reviewOpen = false;
                this.terminalOpen = false;
                this.contextOpen = true;
                this.publishReview();
            },
            closeContext() {
                this.contextOpen = false;
                this.publishReview();
            },
            subscribeState: (listener: (state: any) => void) => { listener(undefined); return () => undefined; },
            subscribeReview: (listener: (open: boolean) => void) => {
                listener(host.reviewOpen);
                host.reviewListeners = [...host.reviewListeners, listener];
                return () => { host.reviewListeners = host.reviewListeners.filter((item: any) => item !== listener); };
            },
            subscribeWorkspace: (listener: (workspace: string, sessionId: string) => void) => {
                listener('/ws', 's1'); return () => undefined;
            },
            toggleWorkspaceFiles() {
                this.filesOpen = !this.filesOpen;
                if (this.filesOpen) {
                    this.workspaceFilesMounted = true;
                    this.terminalOpen = false;
                }
                this.publishReview();
            }
        };
        const project = Buffer.from('workspace:/ws', 'utf8').toString('base64')
            .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        const router: any = {
            url: `/server/${project}/session/s1`,
            params: { sessionId: 's1' },
            events: { subscribe: () => ({ unsubscribe: () => undefined }) },
            navigateByUrl: async () => true
        };
        const ctx = await Application.run(AgentWebSessionPageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: router },
                { provide: AgentWebConsoleHostService, useValue: host },
                { provide: AgentWebSessionCatalogService, useValue: { ensure: async () => ({ id: 's1' }) } },
                { provide: AgentWebWorkspaceService, useValue: {
                    list: async (directory: string) => (tree[directory] || []).slice(),
                    read: async (path: string) => ({ path, content: '', binary: false, truncated: false, size: 0, updatedAt: 1 }),
                    diff: async (staged = false) => {
                        lastDiffStaged = staged;
                        return { available: true, staged, files: [], text: '' };
                    },
                    trash: async () => [],
                    runTerminal: async (command: string, _sessionId: string, workspace: string) => ({
                        stdout: `out:${command}`, stderr: '', exitCode: 0, timedOut: false, cwd: workspace
                    })
                } },
                { provide: AGENT_WEB_CONFIG, useValue: { workspace: '/ws', localeState: { locale: 'en' }, locale: 'en', baseUrl: 'http://localhost:3100' } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebSessionPageComponent) as any;
            const pageHost = ref.instance.host as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            dom.window.document.body.appendChild(root);
            const settle = async (): Promise<void> => {
                for (let index = 0; index < 30; index += 1) await Promise.resolve();
                await new Promise(resolve => setTimeout(resolve, 0));
                for (let index = 0; index < 20; index += 1) await Promise.resolve();
            };
            await settle();
            expect(root.querySelector('.agent-web-workspace')).toEqual(null);

            pageHost.toggleWorkspaceFiles();
            await settle();
            const sessionView = (root.matches('.agent-web-session-view')
                ? root
                : root.querySelector('.agent-web-session-view')) as HTMLElement;
            const workbench = root.querySelector('.agent-web-workbench') as HTMLElement;
            const consoleHost = root.querySelector('.agent-web-console-host') as HTMLElement;
            expect(sessionView.classList.contains('is-workbench')).toEqual(true);
            expect(workbench.hasAttribute('hidden')).toEqual(false);
            expect(consoleHost.hasAttribute('hidden')).toEqual(false);
            expect(!!root.querySelector('.agent-web-workbench-activity')).toEqual(true);
            expect(!!root.querySelector('.agent-web-workbench-status')).toEqual(true);
            const chatResize = root.querySelector('.agent-web-workbench-chat-resize .ui-splitter') as HTMLElement;
            const explorerResize = root.querySelector('.agent-web-workbench-explorer-resize .ui-splitter') as HTMLElement;
            expect(!!chatResize && !!explorerResize).toEqual(true);
            expect(chatResize.getAttribute('role')).toEqual('separator');
            expect(explorerResize.getAttribute('role')).toEqual('separator');
            expect(sessionView.style.getPropertyValue('--agent-web-workbench-chat-width')).toEqual('480px');
            expect(sessionView.style.getPropertyValue('--agent-web-workbench-explorer-width')).toEqual('260px');
            // Dragging the chat separator right grows the start pane; dragging
            // the explorer separator right grows the explorer as well.
            chatResize.dispatchEvent(new dom.window.MouseEvent('pointerdown', { clientX: 480, bubbles: true }));
            dom.window.document.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 520, bubbles: true }));
            dom.window.document.dispatchEvent(new dom.window.MouseEvent('pointerup', { bubbles: true }));
            explorerResize.dispatchEvent(new dom.window.MouseEvent('pointerdown', { clientX: 260, bubbles: true }));
            dom.window.document.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 300, bubbles: true }));
            dom.window.document.dispatchEvent(new dom.window.MouseEvent('pointerup', { bubbles: true }));
            await settle();
            expect(sessionView.style.getPropertyValue('--agent-web-workbench-chat-width')).toEqual('520px');
            expect(sessionView.style.getPropertyValue('--agent-web-workbench-explorer-width')).toEqual('300px');
            const page = ref.instance as any;
            expect(!!root.querySelector('.agent-web-workbench-tabbar')).toEqual(true);
            // Files opens as editor tabs; it does not add a separate view tab.
            expect(root.querySelectorAll('.agent-web-workbench-tab').length).toEqual(0);
            expect(root.querySelector('.agent-web-workbench-tab.is-active')).toEqual(null);
            // The workspace bar above the tree is gone; its actions live in the tree context menu.
            expect(root.querySelector('.agent-web-workspace-head')).toEqual(null);
            expect(root.querySelector('.agent-web-workspace-title')).toEqual(null);
            expect(root.querySelector('.agent-web-workspace-tabs')).toEqual(null);
            expect(root.querySelector('.agent-web-workspace-tools')).toEqual(null);
            expect(page.workbenchAddItems.map((item: any) => item.label)).toEqual([page.webText('review'), page.webText('context'), 'Terminal', 'Open file']);
            expect(page.workbenchAddItems.map((item: any) => item.shortcut)).toEqual(['Ctrl+Alt+R', 'Ctrl+Alt+C', 'Ctrl+Alt+T', 'Ctrl+Alt+P']);
            page.resizeWorkbenchChat(400);
            page.resizeWorkbenchExplorer(320);
            await settle();
            expect(sessionView.style.getPropertyValue('--agent-web-workbench-chat-width')).toEqual('400px');
            expect(sessionView.style.getPropertyValue('--agent-web-workbench-explorer-width')).toEqual('320px');
            const drawerHost = root.querySelector('agent-web-workspace-files') as HTMLElement;
            expect(!!drawerHost).toEqual(true);
            expect(drawerHost.hasAttribute('hidden')).toEqual(false);
            const srcRow = root.querySelector('.agent-web-workspace-row[data-workspace-path="/ws/src"]') as HTMLElement;
            expect(!!srcRow).toEqual(true);
            srcRow.click();
            await settle();
            expect((root.querySelector('.agent-web-workspace-row[data-workspace-path="/ws/src"]') as HTMLElement).getAttribute('aria-expanded'))
                .toEqual('true');
            expect(root.textContent).toContain('app.ts');

            const contextMenu = drawerHost.querySelector('.ui-context-menu') as HTMLElement;
            expect(!!contextMenu).toEqual(true);
            const menuLabels = () => Array.from(contextMenu.querySelectorAll('.ui-context-menu-item-label'))
                .map(label => label.textContent);
            const menuItem = (label: string): HTMLElement => {
                const item = Array.from(contextMenu.querySelectorAll('.ui-context-menu-item'))
                    .find(element => element.querySelector('.ui-context-menu-item-label')?.textContent === label) as HTMLElement | undefined;
                if (!item) throw new Error(`context menu item missing: ${label} / ${menuLabels().join(',')}`);
                return item;
            };
            const openTreeContext = (target: Element, x = 24, y = 36): void => {
                target.dispatchEvent(new dom.window.MouseEvent('contextmenu', {
                    bubbles: true, cancelable: true, clientX: x, clientY: y
                }));
            };

            const expandedSrc = root.querySelector('.agent-web-workspace-row[data-workspace-path="/ws/src"]') as HTMLElement;
            openTreeContext(expandedSrc);
            await settle();
            expect(menuLabels()).toEqual([
                'New file', 'New folder', 'Rename', 'Move', 'Delete', 'Files', 'Changes', 'Trash', 'Refresh', 'Close tab'
            ]);
            menuItem('Changes').click();
            await settle();
            expect(root.textContent).toContain('No pending changes.');
            expect(lastDiffStaged).toEqual(false);

            const changesTree = root.querySelector('.agent-web-workspace-tree') as HTMLElement;
            openTreeContext(changesTree);
            await settle();
            expect(menuLabels()).toEqual(['Files', 'Changes', 'Trash', 'Unstaged', 'Staged', 'Refresh', 'Close tab']);
            menuItem('Staged').click();
            await settle();
            expect(lastDiffStaged).toEqual(true);
            openTreeContext(changesTree);
            await settle();
            menuItem('Trash').click();
            await settle();
            expect(root.textContent).toContain('Trash is empty.');

            openTreeContext(root.querySelector('.agent-web-workspace-tree') as HTMLElement);
            await settle();
            menuItem('Files').click();
            await settle();
            expect((root.querySelector('.agent-web-workspace-row[data-workspace-path="/ws/src"]') as HTMLElement)
                .getAttribute('aria-expanded')).toEqual('true');
            expect(root.textContent).toContain('app.ts');

            openTreeContext(root.querySelector('.agent-web-workspace-rows') as HTMLElement);
            await settle();
            expect(menuLabels()).toEqual(['New file', 'New folder', 'Files', 'Changes', 'Trash', 'Refresh', 'Close tab']);
            menuItem('Close tab').click();
            await settle();
            expect(pageHost.filesOpen).toEqual(false);
            expect(pageHost.workspaceFilesMounted).toEqual(true);
            expect(drawerHost.hasAttribute('hidden')).toEqual(true);
            expect(workbench.hasAttribute('hidden')).toEqual(true);
            expect(sessionView.classList.contains('is-workbench')).toEqual(false);
            expect(consoleHost.hasAttribute('hidden')).toEqual(false);

            pageHost.toggleWorkspaceFiles();
            await settle();
            expect(drawerHost.hasAttribute('hidden')).toEqual(false);
            expect(workbench.hasAttribute('hidden')).toEqual(false);
            expect(sessionView.classList.contains('is-workbench')).toEqual(true);
            const reopenedSrc = root.querySelector('.agent-web-workspace-row[data-workspace-path="/ws/src"]') as HTMLElement;
            expect(reopenedSrc.getAttribute('aria-expanded')).toEqual('true');
            expect(root.textContent).toContain('app.ts');
            openTreeContext(root.querySelector('.agent-web-workspace-rows') as HTMLElement);
            await settle();
            menuItem('Refresh').click();
            await settle();
            expect((root.querySelector('.agent-web-workspace-row[data-workspace-path="/ws/src"]') as HTMLElement)
                .getAttribute('aria-expanded')).toEqual('true');
            expect(root.textContent).toContain('app.ts');
            await settle();

            pageHost.openReview();
            await settle();
            expect(!!root.querySelector('agent-web-review-panel')).toEqual(true);
            expect(workbench.hasAttribute('hidden')).toEqual(false);
            expect(consoleHost.hasAttribute('hidden')).toEqual(false);
            const activityButtons = Array.from(root.querySelectorAll('.agent-web-workbench-activity-button')) as HTMLElement[];
            activityButtons[1].click();
            await settle();
            expect(root.querySelector('agent-web-review-panel')).toEqual(null);
            expect(drawerHost.hasAttribute('hidden')).toEqual(false);
            expect((root.querySelector('.agent-web-workspace-row[data-workspace-path="/ws/src"]') as HTMLElement)
                .getAttribute('aria-expanded')).toEqual('true');

            activityButtons[2].click();
            await settle();
            expect(page.terminalActive).toEqual(true);
            const terminalHost = root.querySelector('agent-web-terminal') as HTMLElement;
            expect(!!terminalHost).toEqual(true);
            expect(terminalHost.hasAttribute('hidden')).toEqual(false);
            expect(!!terminalHost.querySelector('[data-terminal="web-ssh"]')).toEqual(true);
            expect(!!terminalHost.querySelector('.agent-web-terminal-host')).toEqual(true);
            expect((root.querySelector('.agent-web-workbench-tab.is-active')?.textContent || '')).toContain('Terminal');
            page.showFilesWorkbench();
            await settle();
            expect(drawerHost.hasAttribute('hidden')).toEqual(false);
            page.showTerminalWorkbench();
            await settle();
            expect(page.terminalActive).toEqual(true);
            page.closeWorkbenchTab('terminal');
            await settle();
            expect(workbench.hasAttribute('hidden')).toEqual(true);

            activityButtons[3].click();
            await settle();
            expect(page.contextOpen).toEqual(true);
            expect(!!root.querySelector('agent-web-context-panel')).toEqual(true);
            expect((root.querySelector('.agent-web-workbench-tab.is-active')?.textContent || '')).toContain('Context');
            expect(workbench.hasAttribute('hidden')).toEqual(false);
            page.closeWorkbenchTab('context');
            await settle();
            expect(workbench.hasAttribute('hidden')).toEqual(true);
        } finally {
            await ctx.close();
            globalThis.fetch = previousFetch;
            dom.window.close();
        }
    }
    @Test('keeps opened workspace files in editor tabs with switch and close in the workbench')
    async editorTabsDom() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>', {
            pretendToBeVisual: true,
            url: 'http://localhost:3100/server/eA/session/s1'
        });
        const rangeProto = dom.window.Range?.prototype;
        if (rangeProto && typeof rangeProto.getClientRects !== 'function') {
            rangeProto.getClientRects = () => [];
        }
        if (rangeProto && typeof rangeProto.getBoundingClientRect !== 'function') {
            rangeProto.getBoundingClientRect = () => ({
                x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0,
                toJSON() { return this; }
            });
        }
        const previousFetch = globalThis.fetch;
        globalThis.fetch = (async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }), {
            status: 200, headers: { 'Content-Type': 'application/json' }
        })) as any;
        const restoreGlobals = installDomGlobals(dom);
        const tree: Record<string, Array<{ name: string; kind: 'file' | 'directory' }>> = {
            '/ws': [{ name: 'a.ts', kind: 'file' }, { name: 'b.ts', kind: 'file' }]
        };
        const host: any = {
            filesOpen: false,
            workspaceFilesMounted: false,
            reviewOpen: false,
            terminalOpen: false,
            contextOpen: false,
            pendingFile: '',
            pendingFileLine: 0,
            reviewListeners: [] as Array<(open: boolean) => void>,
            mount: async () => undefined,
            dispose: async () => undefined,
            publishReview() {
                for (const listener of this.reviewListeners) listener(this.reviewOpen);
            },
            openReview() { this.filesOpen = false; this.reviewOpen = true; this.publishReview(); },
            closeReview() { this.reviewOpen = false; this.publishReview(); },
            showWorkspaceFiles() {
                this.filesOpen = true; this.workspaceFilesMounted = true;
                this.reviewOpen = false; this.terminalOpen = false; this.publishReview();
            },
            closeWorkspaceFiles() { this.filesOpen = false; this.publishReview(); },
            showTerminalWorkbench() {
                this.filesOpen = false; this.reviewOpen = false; this.terminalOpen = true; this.publishReview();
            },
            closeTerminal() { this.terminalOpen = false; this.publishReview(); },
            showContextWorkbench() { this.filesOpen = false; this.reviewOpen = false; this.terminalOpen = false; this.contextOpen = true; this.publishReview(); },
            closeContext() { this.contextOpen = false; this.publishReview(); },
            subscribeState: (listener: (state: any) => void) => { listener(undefined); return () => undefined; },
            subscribeReview: (listener: (open: boolean) => void) => {
                listener(host.reviewOpen);
                host.reviewListeners = [...host.reviewListeners, listener];
                return () => { host.reviewListeners = host.reviewListeners.filter((item: any) => item !== listener); };
            },
            subscribeWorkspace: (listener: (workspace: string, sessionId: string) => void) => {
                listener('/ws', 's1'); return () => undefined;
            },
            toggleWorkspaceFiles() {
                this.filesOpen = !this.filesOpen;
                if (this.filesOpen) {
                    this.workspaceFilesMounted = true;
                    this.terminalOpen = false;
                }
                this.publishReview();
            }
        };
        const project = Buffer.from('workspace:/ws', 'utf8').toString('base64')
            .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        const router: any = {
            url: `/server/${project}/session/s1`,
            params: { sessionId: 's1' },
            events: { subscribe: () => ({ unsubscribe: () => undefined }) },
            navigateByUrl: async () => true
        };
        const ctx = await Application.run(AgentWebSessionPageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: router },
                { provide: AgentWebConsoleHostService, useValue: host },
                { provide: AgentWebSessionCatalogService, useValue: { ensure: async () => ({ id: 's1' }) } },
                { provide: AgentWebWorkspaceService, useValue: {
                    list: async (directory: string) => (tree[directory] || []).slice(),
                    read: async (path: string) => ({ path, content: `content:${path}`, binary: false, truncated: false, size: 5, updatedAt: 1 })
                } },
                { provide: AGENT_WEB_CONFIG, useValue: { workspace: '/ws', localeState: { locale: 'en' }, locale: 'en', baseUrl: 'http://localhost:3100' } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebSessionPageComponent) as any;
            const pageHost = ref.instance.host as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            dom.window.document.body.appendChild(root);
            const settle = async (): Promise<void> => {
                for (let index = 0; index < 30; index += 1) await Promise.resolve();
                await new Promise(resolve => setTimeout(resolve, 0));
                for (let index = 0; index < 20; index += 1) await Promise.resolve();
            };
            await settle();
            pageHost.toggleWorkspaceFiles();
            await settle();
            const rowA = root.querySelector('.agent-web-workspace-row[data-workspace-path="/ws/a.ts"]') as HTMLElement;
            const rowB = root.querySelector('.agent-web-workspace-row[data-workspace-path="/ws/b.ts"]') as HTMLElement;
            expect(!!rowA && !!rowB).toEqual(true);
            rowA.click();
            await settle();
            await settle();
            const tabs = () => Array.from(root.querySelectorAll('.agent-web-workspace-editor-tab')) as HTMLElement[];
            expect(root.querySelector('.agent-web-workspace-editor-tabs')?.getAttribute('aria-label')).toEqual('Open files');
            // Open files share the single workbench top tab bar instead of a second strip in the preview.
            expect(!!root.querySelector('.agent-web-workbench-tabbar .agent-web-workspace-editor-tabs')).toEqual(true);
            expect(root.querySelector('.agent-web-workspace-preview .agent-web-workspace-editor-tabs')).toEqual(null);
            expect(tabs().length).toEqual(1);
            expect(tabs()[0].textContent).toContain('a.ts');
            expect(tabs()[0].querySelector('[role="tab"]')?.getAttribute('aria-selected')).toEqual('true');
            expect(root.querySelectorAll('.agent-web-workbench-tab.is-active').length).toEqual(0);
            const preview = root.querySelector('.agent-web-workspace-preview') as HTMLElement;
            expect(!!preview).toEqual(true);
            expect(root.querySelector('.agent-web-workspace-preview-head')).toEqual(null);
            expect(root.querySelectorAll('.agent-web-workspace-preview > .agent-web-workspace-actions').length).toEqual(0);

            const drawer = root.querySelector('agent-web-workspace-files') as HTMLElement;
            const contextMenu = drawer.querySelector('.ui-context-menu') as HTMLElement;
            const menuLabels = () => Array.from(contextMenu.querySelectorAll('.ui-context-menu-item-label'))
                .map(label => label.textContent);
            const menuItem = (label: string): HTMLElement => {
                const item = Array.from(contextMenu.querySelectorAll('.ui-context-menu-item'))
                    .find(element => element.querySelector('.ui-context-menu-item-label')?.textContent === label) as HTMLElement | undefined;
                if (!item) throw new Error(`context menu item missing: ${label} / ${menuLabels().join(',')}`);
                return item;
            };
            const openContext = (target: Element, x = 30, y = 40): void => {
                target.dispatchEvent(new dom.window.MouseEvent('contextmenu', {
                    bubbles: true, cancelable: true, clientX: x, clientY: y
                }));
            };
            openContext(rowB);
            await settle();
            expect(menuLabels()).toEqual(['Open', 'Edit', 'Rename', 'Move', 'Delete', 'View diff', 'Files', 'Changes', 'Trash', 'Refresh', 'Close tab']);
            expect(menuLabels().includes('New file') || menuLabels().includes('New folder')).toEqual(false);

            openContext(preview);
            await settle();
            expect(menuLabels()).toEqual(['Edit', 'Rename', 'Move', 'Delete', 'View diff']);
            menuItem('Rename').click();
            await settle();
            const renameInline = preview.querySelector('.agent-web-workspace-inline') as HTMLElement;
            expect(!!renameInline).toEqual(true);
            expect((renameInline.querySelector('input') as HTMLInputElement).value).toEqual('/ws/a.ts');
            (renameInline.querySelectorAll('button') as any)[1].click();
            await settle();
            expect(preview.querySelector('.agent-web-workspace-inline')).toEqual(null);

            openContext(preview);
            await settle();
            menuItem('Delete').click();
            await settle();
            const deleteInline = preview.querySelector('.agent-web-workspace-inline') as HTMLElement;
            expect(!!deleteInline).toEqual(true);
            expect(deleteInline.textContent).toContain('Move a.ts to trash?');
            (deleteInline.querySelectorAll('button') as any)[1].click();
            await settle();
            expect(preview.querySelector('.agent-web-workspace-inline')).toEqual(null);

            rowB.click();
            await settle();
            await settle();
            expect(tabs().length).toEqual(2);
            expect(tabs().map(tab => tab.querySelector('.agent-web-workspace-editor-tab-label')?.textContent))
                .toEqual(['a.ts', 'b.ts']);
            expect(tabs()[1].classList.contains('is-active')).toEqual(true);
            expect(tabs()[1].querySelector('[role="tab"]')?.getAttribute('aria-selected')).toEqual('true');

            (tabs()[0].querySelector('.agent-web-workspace-editor-tab-main') as HTMLElement).click();
            await settle();
            await settle();
            expect(tabs()[0].classList.contains('is-active')).toEqual(true);
            expect(tabs()[1].querySelector('[role="tab"]')?.getAttribute('aria-selected')).toEqual('false');

            (tabs()[1].querySelector('.agent-web-workspace-editor-tab-close') as HTMLElement).click();
            await settle();
            expect(tabs().length).toEqual(1);
            expect(tabs()[0].classList.contains('is-active')).toEqual(true);
            expect(tabs()[0].textContent).toContain('a.ts');

            (tabs()[0].querySelector('.agent-web-workspace-editor-tab-close') as HTMLElement).click();
            await settle();
            expect(tabs().length).toEqual(0);
            expect(root.querySelector('.agent-web-workspace-preview')).toEqual(null);
            expect(root.querySelectorAll('.agent-web-workbench-tab.is-active').length).toEqual(0);
        } finally {
            await ctx.close();
            restoreGlobals();
            globalThis.fetch = previousFetch;
            dom.window.close();
        }
    }

    @Test('review files share the single workbench top tab bar')
    async reviewTabsInTopBar() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>', {
            pretendToBeVisual: true,
            url: 'http://localhost:3100/server/eA/session/s1'
        });
        const rangeProto = dom.window.Range?.prototype;
        if (rangeProto && typeof rangeProto.getClientRects !== 'function') {
            rangeProto.getClientRects = () => [];
        }
        if (rangeProto && typeof rangeProto.getBoundingClientRect !== 'function') {
            rangeProto.getBoundingClientRect = () => ({
                x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0,
                toJSON() { return this; }
            });
        }
        const previousFetch = globalThis.fetch;
        globalThis.fetch = (async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }), {
            status: 200, headers: { 'Content-Type': 'application/json' }
        })) as any;
        const restoreGlobals = installDomGlobals(dom);
        const reviewState: any = {
            workspace: '/ws',
            reviewFileSections: [
                { path: 'src/a.ts', additions: 2, deletions: 1, status: 'update', lines: ['@@ -1,5 +1,6 @@', '-const e = 5;', '+const e = 6;'] },
                { path: 'README.md', additions: 1, deletions: 0, status: 'add', lines: ['@@ -0,0 +1 @@', '+intro'] }
            ],
            reviewLineComments: [],
            reviewFileAnnotations: {}
        };
        const host: any = {
            state: reviewState,
            filesOpen: false,
            workspaceFilesMounted: false,
            reviewOpen: false,
            terminalOpen: false,
            contextOpen: false,
            pendingFile: '',
            pendingFileLine: 0,
            reviewListeners: [] as Array<(open: boolean) => void>,
            mount: async () => undefined,
            dispose: async () => undefined,
            publishReview() {
                for (const listener of this.reviewListeners) listener(this.reviewOpen);
            },
            openReview() { this.filesOpen = false; this.reviewOpen = true; this.publishReview(); },
            closeReview() { this.reviewOpen = false; this.publishReview(); },
            showWorkspaceFiles() {
                this.filesOpen = true; this.workspaceFilesMounted = true;
                this.reviewOpen = false; this.terminalOpen = false; this.publishReview();
            },
            closeWorkspaceFiles() { this.filesOpen = false; this.publishReview(); },
            showTerminalWorkbench() {
                this.filesOpen = false; this.reviewOpen = false; this.terminalOpen = true; this.publishReview();
            },
            closeTerminal() { this.terminalOpen = false; this.publishReview(); },
            showContextWorkbench() { this.filesOpen = false; this.reviewOpen = false; this.contextOpen = true; this.publishReview(); },
            closeContext() { this.contextOpen = false; this.publishReview(); },
            subscribeState: (listener: (state: any) => void) => { listener(reviewState); return () => undefined; },
            subscribeReview: (listener: (open: boolean) => void) => {
                listener(host.reviewOpen);
                host.reviewListeners = [...host.reviewListeners, listener];
                return () => { host.reviewListeners = host.reviewListeners.filter((item: any) => item !== listener); };
            },
            subscribeWorkspace: (listener: (workspace: string, sessionId: string) => void) => {
                listener('/ws', 's1'); return () => undefined;
            }
        };
        const project = Buffer.from('workspace:/ws', 'utf8').toString('base64')
            .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        const router: any = {
            url: `/server/${project}/session/s1`,
            params: { sessionId: 's1' },
            events: { subscribe: () => ({ unsubscribe: () => undefined }) },
            navigateByUrl: async () => true
        };
        const ctx = await Application.run(AgentWebSessionPageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: router },
                { provide: AgentWebConsoleHostService, useValue: host },
                { provide: AgentWebSessionCatalogService, useValue: { ensure: async () => ({ id: 's1' }) } },
                { provide: AgentWebWorkspaceService, useValue: {} },
                { provide: AGENT_WEB_CONFIG, useValue: { workspace: '/ws', localeState: { locale: 'en' }, locale: 'en', baseUrl: 'http://localhost:3100' } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebSessionPageComponent) as any;
            const pageHost = ref.instance.host as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            dom.window.document.body.appendChild(root);
            const settle = async (): Promise<void> => {
                for (let index = 0; index < 30; index += 1) await Promise.resolve();
                await new Promise(resolve => setTimeout(resolve, 0));
                for (let index = 0; index < 20; index += 1) await Promise.resolve();
            };
            await settle();
            pageHost.openReview();
            await settle();
            const tabbar = root.querySelector('.agent-web-workbench-tabbar') as HTMLElement;
            const tabs = () => Array.from(tabbar.querySelectorAll('.agent-web-review-tab')) as HTMLElement[];
            expect(tabs().length).toEqual(1);
            expect(tabs()[0].textContent).toContain('a.ts');
            expect(tabs()[0].querySelector('[role="tab"]')?.getAttribute('aria-selected')).toEqual('true');
            expect(root.querySelector('agent-web-review-panel .agent-web-review-tabs')).toEqual(null);

            const readme = Array.from(root.querySelectorAll('.agent-web-review-file-row'))
                .find(row => row.textContent?.includes('README.md')) as HTMLElement;
            readme.click();
            await settle();
            expect(tabs().length).toEqual(2);
            expect(tabs()[1].classList.contains('is-active')).toEqual(true);

            (tabs()[0].querySelector('.agent-web-review-tab-main') as HTMLElement).click();
            await settle();
            expect(tabs()[0].classList.contains('is-active')).toEqual(true);
            expect(tabs()[1].querySelector('[role="tab"]')?.getAttribute('aria-selected')).toEqual('false');

            (tabs()[1].querySelector('.agent-web-review-tab-close') as HTMLElement).click();
            await settle();
            expect(tabs().length).toEqual(1);
            expect(tabs()[0].textContent).toContain('a.ts');
        } finally {
            await ctx.close();
            restoreGlobals();
            globalThis.fetch = previousFetch;
            dom.window.close();
        }
    }

}
