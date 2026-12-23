import expect = require('expect');
import { Subject } from 'rxjs';
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { Router } from '@tsdi/components/router';
import { AgentWebHomePageComponent } from '../web/pages/home.page';
import { AgentWebShellComponent } from '../web/shell';
import { AgentWebSessionCatalogService, type AgentWebSessionSummary } from '../web-console/session-catalog';
import { AgentWebWorkspaceService, type AgentWebWorkspaceInfo } from '../web-console/workspace-service';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { AGENT_WEB_CONFIG, type AgentWebConfig } from '../web-console/web-config';

function route(projectId: string, sessionId: string): string {
    const encoded = Buffer.from(projectId, 'utf8').toString('base64')
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
    return `/server/${encoded}/session/${sessionId}`;
}

async function settle(times = 30): Promise<void> {
    for (let index = 0; index < times; index++) {
        await Promise.resolve();
    }
}

@Suite('web Observable data sources')
export class WebObservableDataSourceTest {
    @Test('Home template bindings follow session and approval Observable emissions and unsubscribe on destroy')
    async homeObservableBindings() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const sessions$ = new Subject<AgentWebSessionSummary[]>();
        const approvals$ = new Subject<any[]>();
        const ctx = await Application.run(AgentWebHomePageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: { navigateByUrl: async () => undefined } },
                { provide: AgentWebSessionCatalogService, useValue: {
                    list: async () => [],
                    list$: () => sessions$,
                    pendingApprovals$: () => approvals$,
                    route: (project: string, id: string) => `${project}/${id}`,
                    create: async () => null,
                    setPinned: async () => undefined,
                    setArchived: async () => undefined,
                    setTitle: async () => undefined
                } },
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebHomePageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            expect(sessions$.observed).toBe(true);
            expect(approvals$.observed).toBe(true);

            sessions$.next([
                { id: 'one', title: 'Alpha', projectId: '/first', lastActiveAt: Date.now() },
                { id: 'two', title: 'Beta', projectId: '/second', lastActiveAt: Date.now() - 1000 }
            ]);
            approvals$.next([]);
            await settle();
            expect(root.textContent).toContain('Alpha');
            expect(root.textContent).toContain('Beta');

            sessions$.next([
                { id: 'three', title: 'Gamma', projectId: '/third', lastActiveAt: Date.now() },
                { id: 'four', title: 'Delta', projectId: '/fourth', lastActiveAt: Date.now() - 1000 }
            ]);
            approvals$.next([{ id: 'a1', sessionId: 'three', toolName: 'terminal', summary: 'run' }]);
            await settle();
            expect(root.textContent).toContain('Gamma');
            expect(root.textContent).not.toContain('Alpha');
            expect(root.textContent).toContain('1 approvals');

            await ctx.close();
            expect(sessions$.observed).toBe(false);
            expect(approvals$.observed).toBe(false);
        } finally {
            try { await ctx.close(); } catch { /* already closed */ }
            dom.window.close();
        }
    }

    @Test('shell project details follow workspace info$ emissions and unsubscribe on destroy')
    async shellProjectInfoObservable() {
        const { JSDOM } = require('jsdom');
        const url = route('workspace', 'a');
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: `http://localhost${url}` });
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
        const originalFetch = globalThis.fetch;
        globalThis.fetch = (async (_url: string, init: any) => {
            const body = JSON.parse(String(init?.body || '{}'));
            const result = body.method === 'settings.store.get' ? {} : { ok: true };
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), { status: 200 });
        }) as typeof fetch;
        const info$ = new Subject<AgentWebWorkspaceInfo>();
        let infoPromiseCalls = 0;
        const router: any = {
            url,
            navigated: true,
            events: { subscribe: () => ({ unsubscribe: () => undefined }) },
            navigateByUrl: async () => true
        };
        const catalog: any = {
            list: async () => [{ id: 'a', title: 'Alpha', projectId: 'workspace', workspace: '/ws', lastActiveAt: 1 }],
            create: async () => null,
            route,
            search: async () => [],
            pendingApprovalCount: async () => 0
        };
        const workspace: any = {
            search: async () => [],
            info$: () => info$,
            info: async () => {
                infoPromiseCalls += 1;
                return { workspace: '/ws', git: { available: false, modified: 0 }, metadata: {} };
            }
        };
        const consoleHost: any = { command: async () => true, hasConsole: false, subscribeState: (listener: (state: any) => void) => { listener({}); return () => undefined; } };
        const config: AgentWebConfig = { baseUrl: 'http://127.0.0.1:1', workspace: '/ws' };
        let ctx: any;
        try {
            ctx = await Application.run(AgentWebShellComponent, {
                deps: [HtmlTemplateModule, ComponentsModule],
                providers: [
                    { provide: DOCUMENT, useValue: dom.window.document },
                    { provide: Router, useValue: router },
                    { provide: AGENT_WEB_CONFIG, useValue: config },
                    { provide: AgentWebSessionCatalogService, useValue: catalog },
                    { provide: AgentWebWorkspaceService, useValue: workspace },
                    { provide: AgentWebConsoleHostService, useValue: consoleHost }
                ]
            });
            const ref = ctx.runners.getRef(AgentWebShellComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            await settle();
            await ref.instance.refreshProjectInfo();
            await settle();
            const label = () => (root.querySelector('.agent-web-project-trigger-label') as HTMLElement | null)?.textContent || '';
            expect(label()).toContain('workspace');

            info$.next({
                workspace: '/ws',
                git: { available: true, branch: 'main', modified: 3 },
                metadata: { name: 'Observable Project' }
            });
            await settle();
            expect(label()).toBe('Observable Project');
            expect(ref.instance.projectDetails.branch).toBe('main');

            await ctx.close();
            ctx = undefined;
            expect(info$.observed).toBe(false);
            expect(infoPromiseCalls).toBe(0);
        } finally {
            if (ctx) await ctx.close().catch(() => undefined);
            globalThis.fetch = originalFetch;
            (globalThis as any).window = globals.window;
            (globalThis as any).document = globals.document;
            (globalThis as any).localStorage = globals.localStorage;
            (globalThis as any).location = globals.location;
            dom.window.close();
        }
    }
}
