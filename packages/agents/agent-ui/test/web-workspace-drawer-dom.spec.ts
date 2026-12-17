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
            mount: async () => undefined,
            dispose: async () => undefined,
            closeReview() { this.reviewOpen = false; },
            subscribeState: (listener: (state: any) => void) => { listener(undefined); return () => undefined; },
            subscribeReview: (listener: (open: boolean) => void) => { listener(false); return () => undefined; },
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
            const settle = async (): Promise<void> => {
                for (let index = 0; index < 30; index += 1) await Promise.resolve();
                await new Promise(resolve => setTimeout(resolve, 0));
                for (let index = 0; index < 20; index += 1) await Promise.resolve();
            };
            await settle();
            expect(root.querySelector('.agent-web-workspace')).toEqual(null);

            pageHost.toggleWorkspaceFiles();
            await settle();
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

            const tabs = Array.from(root.querySelectorAll('.agent-web-workspace-tabs button')) as HTMLElement[];
            tabs[1].click();
            await settle();
            expect(tabs[1].classList.contains('is-active')).toEqual(true);
            const closeButton = Array.from(root.querySelectorAll('.agent-web-workspace-head button')).pop() as HTMLElement;
            closeButton.click();
            await settle();
            expect(pageHost.filesOpen).toEqual(false);
            expect(pageHost.workspaceFilesMounted).toEqual(true);
            expect(drawerHost.hasAttribute('hidden')).toEqual(true);

            pageHost.toggleWorkspaceFiles();
            await settle();
            expect(drawerHost.hasAttribute('hidden')).toEqual(false);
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
        } finally {
            await ctx.close();
            globalThis.fetch = previousFetch;
            dom.window.close();
        }
    }
}
