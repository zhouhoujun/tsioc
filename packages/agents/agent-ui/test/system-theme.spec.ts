import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { JSDOM } from 'jsdom';
import { resolveTerminalColorScheme } from '../src/AgentConsoleSystemTheme';
import { agentConsoleThemes, resolveAgentConsoleTheme } from '../src/AgentConsoleTheme';
import { Application } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { AgentWebConsoleChromeComponent } from '../web-console/chrome';

@Component({
    selector: 'system-theme-test-host',
    imports: [AgentWebConsoleChromeComponent],
    template: `<agent-web-console-chrome :document="document" :root="root" :preference="preference"
        :state="state" :getThemeName="getThemeName"></agent-web-console-chrome>`
})
class SystemThemeHost {
    document!: Document;
    root: Element | null = null;
    preference?: any;
    state: any;
    getThemeName = () => 'system';
}

@Suite('system console theme')
export class SystemThemeTest {
    @Test('uses the ANSI background hint and falls back to dark for missing or invalid values')
    terminalHint() {
        for (const hint of ['0;15', '0;default;15', '0;231', '0;255']) {
            const scheme = resolveTerminalColorScheme(hint);
            expect(scheme).toBe('light');
            expect(resolveAgentConsoleTheme('system', scheme)).toBe(agentConsoleThemes.light);
        }
        for (const hint of [undefined, '15;0', '15;16', '15;232', 'default', '0;256', '256;15', '0;-1']) {
            expect(resolveTerminalColorScheme(hint)).toBe('dark');
        }
        expect(resolveAgentConsoleTheme('system')).toBe(agentConsoleThemes.dark);
    }

    @Test('updates the selected system theme and detaches the browser listener on disposal')
    async browserPreference() {
        const { window } = new JSDOM('<meta name="theme-color"><main></main>');
        const root = window.document.querySelector('main');
        const preference = Object.assign(new window.EventTarget(), { matches: true });
        let theme: ReturnType<typeof resolveAgentConsoleTheme> = undefined;
        const state = {
            systemColorScheme: 'dark' as 'light' | 'dark',
            setTheme(value?: ReturnType<typeof resolveAgentConsoleTheme> | null) { theme = value ?? undefined; },
            customThemeAnchors: {}
        };
        const ctx = await Application.run(ComponentsModule, {
            deps: [HtmlTemplateModule],
            providers: [{ provide: DOCUMENT, useValue: window.document }]
        });
        const ref = ctx.get(ComponentFactory).create(SystemThemeHost, { injector: ctx }) as ComponentRef<SystemThemeHost>;
        const host = ref.instance as any;
        host.document = window.document;
        host.root = root;
        host.preference = preference;
        host.state = state;
        await ref.render();
        let closed = false;
        const close = async (): Promise<void> => {
            if (closed) return;
            closed = true;
            (ref as any).destroy?.();
            await ctx.close();
        };
        try {
            const html = window.document.documentElement;
            expect(html.getAttribute('data-agent-theme')).toBe('system');
            expect(root?.getAttribute('data-theme')).toBe('light');
            expect(theme).toBe(agentConsoleThemes.light);
            preference.matches = false;
            preference.dispatchEvent(new window.Event('change'));
            expect(root?.getAttribute('data-theme')).toBe('dark');
            expect(theme).toBe(agentConsoleThemes.dark);
            expect(html.getAttribute('data-agent-system-scheme')).toBe('dark');
            await close();
            preference.matches = true;
            preference.dispatchEvent(new window.Event('change'));
            expect(html.hasAttribute('data-agent-theme')).toBe(false);
            expect(state.systemColorScheme).toBe('dark');
        } finally {
            await close();
            window.close();
        }
    }
}
