import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import { AgentWebProjectSettingsPageComponent } from '../web/pages/project-settings.page';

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
