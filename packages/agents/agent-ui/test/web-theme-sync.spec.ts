import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { JSDOM } from 'jsdom';
import { AgentWebConsoleChromeComponent } from '../web-console/chrome';

@Component({
    selector: 'theme-sync-test-host',
    imports: [AgentWebConsoleChromeComponent],
    template: `<agent-web-console-chrome :document="document" :root="root" :preference="preference"
        :state="state" :getThemeName="getThemeName"></agent-web-console-chrome>`
})
class ThemeSyncHost {
    document!: Document;
    root: Element | null = null;
    preference?: any;
    themeName = 'dark';
    state = {
        systemColorScheme: 'dark' as 'light' | 'dark',
        setTheme(_value?: any) { /* no-op */ },
        customThemeAnchors: {} as Record<string, any>
    };
    getThemeName = () => this.themeName;
}

async function mountTheme(doc: Document, options: { themeName: string; anchors?: Record<string, any>; preference?: any }) {
    const ctx = await Application.run(ComponentsModule, {
        deps: [HtmlTemplateModule],
        providers: [{ provide: DOCUMENT, useValue: doc }]
    });
    const ref = ctx.get(ComponentFactory).create(ThemeSyncHost, { injector: ctx }) as ComponentRef<ThemeSyncHost>;
    const host = ref.instance as any;
    host.document = doc;
    host.root = doc.getElementById('root');
    host.themeName = options.themeName;
    host.preference = options.preference;
    if (options.anchors) host.state.customThemeAnchors = options.anchors;
    await ref.render();
    return { ctx, host, ref };
}

@Suite('web custom theme sync')
export class WebThemeSyncTest {
    private document() {
        return new JSDOM('<!DOCTYPE html><html><head><meta name="theme-color" content="#000"></head><body><div id="root"></div></body></html>').window.document as Document;
    }

    @Test('applies custom theme anchors and clears them for built-ins')
    async customAnchors() {
        const doc = this.document();
        const root = doc.getElementById('root');
        const win = doc.defaultView!;
        const preference = Object.assign(new win.EventTarget(), { matches: false });
        const { ctx, host, ref } = await mountTheme(doc, {
            themeName: 'ocean',
            preference,
            anchors: { ocean: { bg: '#001122', fg: '#ddeeff', accent: '#33aaff', danger: '#ff5566' } }
        });
        try {
            expect(root?.getAttribute('data-theme')).toEqual('ocean');
            expect(doc.documentElement.getAttribute('data-agent-theme')).toEqual('ocean');
            const style = doc.documentElement.style;
            expect(style.getPropertyValue('--agent-web-bg')).toEqual('#001122');
            expect(style.getPropertyValue('--agent-web-accent')).toEqual('#33aaff');
            expect(style.getPropertyValue('--agent-web-danger')).toEqual('#ff5566');
            expect(doc.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toEqual('#001122');

            host.themeName = 'dark';
            preference.dispatchEvent(new win.Event('change'));
            expect(root?.getAttribute('data-theme')).toEqual('dark');
            expect(style.getPropertyValue('--agent-web-bg')).toEqual('');
        } finally {
            (ref as any).destroy?.();
            await ctx.close();
        }
    }

    @Test('falls back to dark for an unknown theme without anchors')
    async unknown() {
        const doc = this.document();
        const { ctx, ref } = await mountTheme(doc, { themeName: 'missing' });
        try {
            const root = doc.getElementById('root');
            expect(root?.getAttribute('data-theme')).toEqual('dark');
            expect(doc.documentElement.getAttribute('data-agent-theme')).toEqual('dark');
        } finally {
            (ref as any).destroy?.();
            await ctx.close();
        }
    }
}
