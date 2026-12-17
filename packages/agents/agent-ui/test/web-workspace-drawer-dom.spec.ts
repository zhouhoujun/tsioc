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
        const host: any = {
            filesOpen: false,
            workspaceFilesMounted: false,
            reviewOpen: false,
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
                if (this.filesOpen) this.workspaceFilesMounted = true;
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
                    diff: async () => ({ available: true, staged: false, files: [], text: '' })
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

            const modeTablist = root.querySelector('.agent-web-workspace-mode-tabs') as HTMLElement;
            expect(modeTablist.getAttribute('role')).toEqual('tablist');
            const modeTabs = Array.from(modeTablist.querySelectorAll('[role="tab"]')) as HTMLElement[];
            expect(modeTabs.map(tab => tab.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
            expect(modeTabs.map(tab => tab.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
            modeTabs[0].focus();
            modeTabs[0].dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
            await settle();
            expect(modeTabs[1].getAttribute('aria-selected')).toEqual('true');
            expect(modeTabs[1].getAttribute('tabindex')).toEqual('0');
            expect(dom.window.document.activeElement === modeTabs[1]).toEqual(true);

            const tabs = Array.from(root.querySelectorAll('.agent-web-workspace-tabs button')) as HTMLElement[];
            expect(tabs[1].classList.contains('is-active')).toEqual(true);
            const closeButton = Array.from(root.querySelectorAll('.agent-web-workspace-head button')).pop() as HTMLElement;
            closeButton.click();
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
            const reopenedTabs = Array.from(root.querySelectorAll('.agent-web-workspace-tabs button')) as HTMLElement[];
            expect(reopenedTabs[1].classList.contains('is-active')).toEqual(true);
            reopenedTabs[0].click();
            await settle();
            const reopenedSrc = root.querySelector('.agent-web-workspace-row[data-workspace-path="/ws/src"]') as HTMLElement;
            expect(reopenedSrc.getAttribute('aria-expanded')).toEqual('true');
            expect(root.textContent).toContain('app.ts');
            const refreshButton = Array.from(root.querySelectorAll('.agent-web-workspace-head button'))
                .find(button => button.getAttribute('title') === 'Refresh') as HTMLElement;
            refreshButton.click();
            await settle();
            expect((root.querySelector('.agent-web-workspace-row[data-workspace-path="/ws/src"]') as HTMLElement)
                .getAttribute('aria-expanded')).toEqual('true');
            expect(root.textContent).toContain('app.ts');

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
        } finally {
            await ctx.close();
            globalThis.fetch = previousFetch;
            dom.window.close();
        }
    }
}
