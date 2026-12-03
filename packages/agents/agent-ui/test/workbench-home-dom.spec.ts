import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { Router } from '@tsdi/components/router';
import { AgentWebHomePageComponent } from '../web/pages/home.page';
import { AgentWebSessionCatalogService } from '../web-console/session-catalog';
import { AGENT_WEB_CONFIG } from '../web-console/web-config';

@Suite('workbench home DOM')
export class WorkbenchHomeDomTest {
    @Test('renders projects, filters and routes from actual DOM events')
    async home() {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        const routes: string[] = [];
        const localeState = { locale: 'en' };
        const sessions = [
            { id: 'one', title: 'Alpha', projectId: '/first', lastActiveAt: Date.now() },
            { id: 'two', title: 'Beta', projectId: '/second', lastActiveAt: Date.now() }
        ];
        const ctx = await Application.run(AgentWebHomePageComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: dom.window.document },
                { provide: Router, useValue: { navigateByUrl: async (url: string) => { routes.push(url); } } },
                { provide: AgentWebSessionCatalogService, useValue: { list: async () => sessions, route: (project: string, id: string) => `${project}/${id}`, create: async () => sessions[0] } },
                { provide: AGENT_WEB_CONFIG, useValue: { localeState } }
            ]
        });
        try {
            const ref = ctx.runners.getRef(AgentWebHomePageComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
            await settle();
            expect(root.textContent).toContain('Alpha');
            expect(root.querySelectorAll('.home-project').length).toBe(3);
            const search = root.querySelector('.home-search') as HTMLInputElement;
            search.value = 'Beta';
            search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
            await settle();
            expect(root.textContent).not.toContain('Alpha');
            expect(root.textContent).toContain('Beta');
            (root.querySelector('.home-session') as HTMLElement).click();
            await settle();
            expect(routes).toEqual(['/second/two']);
            ref.instance.config.localeState.locale = 'zh-CN';
            await settle();
            expect(root.textContent).toContain('新建会话');
            expect(root.textContent).toContain('刚刚');
            expect(root.textContent).not.toContain('<1m');
        } finally {
            await ctx.close();
            dom.window.close();
        }
    }
}
