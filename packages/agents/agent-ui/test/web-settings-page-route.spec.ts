import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import { AgentWebSettingsPageComponent } from '../web/pages/settings.page';

/** Routed `/settings` page shell: mounts the console then owns the tab title. */
@Suite('web settings route page')
export class AgentWebSettingsRoutePageTest {
    @Test('opens the requested settings section from the route query')
    async settingsSectionQuery() {
        const dom = new JSDOM('<!DOCTYPE html><html><head><title>before</title></head><body><div class="agent-web-console-host"></div></body></html>', { url: 'http://localhost/settings?section=integrations' });
        const previousDocument = (globalThis as any).document;
        (globalThis as any).document = dom.window.document;
        try {
            const selected: string[] = [];
            const elementRef: any = { nativeElement: dom.window.document.body };
            const host: any = {
                mount: async () => undefined,
                dispose: async () => undefined,
                state: {
                    settingsPageSectionAction: async (id: string) => { selected.push(id); }
                }
            };
            const catalog: any = { ensure: async () => ({ id: 's1' }) };
            const page = new AgentWebSettingsPageComponent(elementRef, host, catalog, { localeState: { locale: 'en' } } as any);
            await page.onAfterViewInit();
            expect(selected).toEqual(['integrations']);
            await page.onDestroy();
        } finally {
            (globalThis as any).document = previousDocument;
            dom.window.close();
        }
    }

    @Test('opens the requested integration extension tab from the route query')
    async settingsExtensionQuery() {
        const dom = new JSDOM('<!DOCTYPE html><html><head><title>before</title></head><body><div class="agent-web-console-host"></div></body></html>', { url: 'http://localhost/settings?section=integrations&extension=skills' });
        const previousDocument = (globalThis as any).document;
        (globalThis as any).document = dom.window.document;
        try {
            const selected: Array<[string, string | undefined]> = [];
            const elementRef: any = { nativeElement: dom.window.document.body };
            const host: any = {
                mount: async () => undefined,
                dispose: async () => undefined,
                state: {
                    settingsPageSectionAction: async (id: string, tab?: string) => { selected.push([id, tab]); }
                }
            };
            const catalog: any = { ensure: async () => ({ id: 's1' }) };
            const page = new AgentWebSettingsPageComponent(elementRef, host, catalog, { localeState: { locale: 'en' } } as any);
            await page.onAfterViewInit();
            expect(selected).toEqual([['integrations', 'skills']]);
            await page.onDestroy();
        } finally {
            (globalThis as any).document = previousDocument;
            dom.window.close();
        }
    }

    @Test('sets the localized settings tab title after mounting the console')
    async settingsTitle() {
        const dom = new JSDOM('<!DOCTYPE html><html><head><title>before</title></head><body><div class="agent-web-console-host"></div></body></html>', { url: 'http://localhost/settings' });
        const previousDocument = (globalThis as any).document;
        (globalThis as any).document = dom.window.document;
        try {
            const mounted: any[] = [];
            const elementRef: any = { nativeElement: dom.window.document.body };
            const host: any = {
                mount: async (_container: any, options: any) => {
                    // The console writes its dynamic session title during bootstrap.
                    dom.window.document.title = '/ws · idle · s1 · model · /ws · tsdi-agent';
                    mounted.push(options);
                },
                dispose: async () => undefined
            };
            const catalog: any = { ensure: async () => ({ id: 's1' }) };
            const page = new AgentWebSettingsPageComponent(elementRef, host, catalog, { localeState: { locale: 'en' } } as any);
            await page.onAfterViewInit();
            expect(mounted).toEqual([{ sessionId: 's1', settings: true }]);
            expect(dom.window.document.title).toEqual('Settings · TSDI Agent');
            await page.onDestroy();
        } finally {
            (globalThis as any).document = previousDocument;
            dom.window.close();
        }
    }
}
