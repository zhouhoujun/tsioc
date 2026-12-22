import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import { Application } from '@tsdi/core';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { AgentWebProjectSettingsPageComponent } from '../web/pages/project-settings.page';
import { AgentWebWorkspaceService } from '../web-console/workspace-service';
import { AGENT_WEB_CONFIG } from '../web-console/web-config';

/** Workspace-scoped project settings route backed by gateway RPCs. */
@Suite('web project settings page')
export class AgentWebProjectSettingsPageTest {
    private withDocument(run: (dom: JSDOM) => Promise<void>): Promise<void> {
        const dom = new JSDOM('<!DOCTYPE html><html><head><title>before</title></head><body></body></html>', { url: 'http://localhost/settings/project' });
        const previousDocument = (globalThis as any).document;
        (globalThis as any).document = dom.window.document;
        return run(dom).finally(() => {
            (globalThis as any).document = previousDocument;
            dom.window.close();
        });
    }


    @Test('renders the shared project settings fields and labels in the routed page')
    async rendersSharedForm() {
        const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/settings/project' });
        try {
            const ctx = await Application.run(AgentWebProjectSettingsPageComponent, {
                deps: [ComponentsModule, HtmlTemplateModule],
                providers: [
                    { provide: DOCUMENT, useValue: dom.window.document },
                    { provide: AGENT_WEB_CONFIG, useValue: { workspace: '/work', localeState: { locale: 'en' } } },
                    { provide: AgentWebWorkspaceService, useValue: {
                        request: async () => ({
                            workspace: '/work',
                            git: { available: true, modified: 0 },
                            metadata: { name: 'Alpha' }
                        })
                    } }
                ]
            });
            const ref = ctx.runners.getRef(AgentWebProjectSettingsPageComponent) as any;
            await ref.render();
            const inputs = ref.hostView.rootNodes[0]?.querySelectorAll?.('[data-project-settings="true"] input, [data-project-settings="true"] textarea') || [];
            expect(inputs.length).toEqual(4);
            await ctx.close();
            expect(dom.window.document.body).toBeTruthy();
        } finally {
            dom.window.close();
        }
    }

    @Test('sets a distinguishable tab title and loads the workspace metadata')
    async titleAndRows() {
        await this.withDocument(async dom => {
            const requests: Array<{ method: string; params: any }> = [];
            const workspace: any = {
                request: async (method: string, params: any) => {
                    requests.push({ method, params });
                    return {
                        workspace: params?.workspace || '/work',
                        git: { available: true, branch: 'main', modified: 2 },
                        metadata: { name: 'Alpha', color: 'blue' }
                    };
                }
            };
            const page = new AgentWebProjectSettingsPageComponent(workspace, { workspace: '/work', locale: 'en' } as any);
            await page.onInit();
            expect(dom.window.document.title).toEqual('Project settings · TSDI Agent');
            expect(requests[0].method).toEqual('workspace.info');
            expect(requests[0].params).toEqual({ workspace: '/work' });
            expect(page.values.name).toEqual('Alpha');
            expect(page.info.git.modified).toEqual(2);
        });
    }
}
