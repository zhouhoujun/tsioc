import expect = require('expect');
import { readFileSync } from 'fs';
import { join } from 'path';
import { JSDOM } from 'jsdom';
import { Application } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { WebConsoleChromeComponent } from '../web-console/chrome';

@Component({
    selector: 'theme-token-test-host',
    imports: [WebConsoleChromeComponent],
    template: `<agent-web-console-chrome :document="document" :root="root" :state="state" :getThemeName="getThemeName"></agent-web-console-chrome>`
})
class ThemeTokenHost {
    document!: Document;
    root: Element | null = null;
    state: any = { systemColorScheme: 'dark', setTheme() {}, customThemeAnchors: {} };
    themeName = 'dark';
    getThemeName = () => this.themeName;
}

async function applyWebTheme(doc: Document, root: Element, themeName: string): Promise<() => Promise<void>> {
    const ctx = await Application.run(ComponentsModule, {
        deps: [HtmlTemplateModule],
        providers: [{ provide: DOCUMENT, useValue: doc }]
    });
    const ref = ctx.get(ComponentFactory).create(ThemeTokenHost, { injector: ctx }) as ComponentRef<ThemeTokenHost>;
    const host = ref.instance as any;
    host.document = doc;
    host.root = root;
    host.themeName = themeName;
    await ref.render();
    return async () => {
        (ref as any).destroy?.();
        await ctx.close();
    };
}

/** Keep common widgets embedded in the web console on the console theme. */
describe('Web console common token bridge', () => {
    const css = readFileSync(join(__dirname, '../web/console.css'), 'utf8');

    it('mirrors graphite onto the document, root and browser chrome', async () => {
        const dom = new JSDOM('<!DOCTYPE html><html><head><meta name="theme-color"></head><body></body></html>');
        const root = dom.window.document.createElement('main');
        const dispose = await applyWebTheme(dom.window.document, root, 'graphite');
        try {
            expect(root.getAttribute('data-theme')).toEqual('graphite');
            expect(dom.window.document.documentElement.getAttribute('data-agent-theme')).toEqual('graphite');
            expect(dom.window.document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toEqual('#101010');
            expect(dom.window.document.documentElement.style.colorScheme).toEqual('dark');
        } finally {
            await dispose();
        }
    });

    it('falls back to dark for an unknown web theme', async () => {
        const dom = new JSDOM('<!DOCTYPE html><html><head><meta name="theme-color"></head><body></body></html>');
        const root = dom.window.document.createElement('main');
        const dispose = await applyWebTheme(dom.window.document, root, 'not-a-theme');
        try {
            expect(root.getAttribute('data-theme')).toEqual('dark');
            expect(dom.window.document.documentElement.getAttribute('data-agent-theme')).toEqual('dark');
            expect(dom.window.document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toEqual('#0f0f0f');
        } finally {
            await dispose();
        }
    });

    it('maps --ui-* to the agent web theme variables', () => {
        for (const [token, source] of [
            ['--ui-bg', '--agent-web-bg'],
            ['--ui-card-bg', '--agent-web-panel'],
            ['--ui-border', '--agent-web-border'],
            ['--ui-link-fg', '--agent-web-link'],
            ['--ui-danger-fg', '--agent-web-danger'],
            ['--ui-data-table-head-bg', '--agent-web-table-head']
        ]) {
            expect(css).toContain(`${token}: var(${source})`);
        }
    });

    function ruleBody(selector: string): string {
        return ruleBodies(selector)[0] || '';
    }

    function ruleBodies(selector: string): string[] {
        const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return [...css.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'g'))].map(match => match[1]);
    }

    function lastRuleBody(selector: string): string {
        const bodies = ruleBodies(selector);
        return bodies[bodies.length - 1] || '';
    }

    function themeBlock(theme: string): string {
        const marker = theme === 'dark' ? ':root {' : `html[data-agent-theme="${theme}"] {`;
        const start = css.indexOf(marker);
        return start < 0 ? '' : css.slice(start + marker.length, css.indexOf('}', start));
    }

    const rootBlock = themeBlock('dark');

    function rawToken(theme: string, token: string): string {
        const pattern = new RegExp(`--${token}:\\s*([^;]+);`);
        return (themeBlock(theme).match(pattern) || rootBlock.match(pattern))?.[1]?.trim() || '';
    }

    function resolveToken(theme: string, token: string, depth = 0): string {
        const value = rawToken(theme, token);
        const reference = /^var\((--[^)]+)\)$/.exec(value);
        return reference && depth < 4
            ? resolveToken(theme, reference[1].slice(2), depth + 1)
            : value;
    }

    function luminance(hex: string): number {
        const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
        const [red, green, blue] = channels.map(value => value <= 0.03928
            ? value / 12.92
            : Math.pow((value + 0.055) / 1.055, 2.4));
        return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    }

    function contrast(left: string, right: string): number {
        const [high, low] = [luminance(left), luminance(right)].sort((a, b) => b - a);
        return (high + 0.05) / (low + 0.05);
    }

    it('groups the transcript into turns and honors reduced motion', () => {
        expect(css).toContain('[data-turn-start="true"]');
        expect(css).toContain('--agent-web-turn-gap');
        expect(css).toContain('prefers-reduced-motion');
        expect(css).toContain('--agent-web-shadow-dock');
        expect(css).toContain('.web-code-block[data-wrapped="true"]');
        expect(css).toContain('.web-code-block[data-wrapped="true"] .markdown-code-token');
        expect(css).toContain('.input-entry::before');
    });

    it('derives error, hint and focus colors from theme tokens', () => {
        expect(ruleBody('#agent-console agent-select-panel .select-error'))
            .toContain('color: var(--agent-web-danger)');
        expect(ruleBody('#agent-console textarea.agent-input::placeholder'))
            .toContain('color: var(--agent-web-muted)');
        const errorCard = ruleBody('#agent-console .message-template-error');
        expect(errorCard).toContain('border: 1px solid color-mix(in srgb, var(--agent-web-danger) 30%, transparent)');
        expect(errorCard).toContain('background: color-mix(in srgb, var(--agent-web-danger) 6%, transparent) !important');
        expect(ruleBody('#agent-console .console-input-panel .input-shell:focus-within'))
            .toContain('color-mix(in srgb, var(--agent-web-focus) 16%, transparent)');
    });

    it('floats composer menus above the dock at the composer width', () => {
        const region = ruleBody('#agent-console .agent-console > [renderregion="menu"]');
        expect(region).toContain('position: absolute');
        expect(region).toContain('bottom: var(--agent-web-footer-height');
        expect(region).not.toContain('bottom: calc(var(--agent-web-footer-height, 96px) + 8px)');
        const anchored = lastRuleBody('#agent-console [renderregion="menu"] .console-panel');
        expect(anchored).toContain('width: 100% !important');
        expect(anchored).toContain('max-width: none !important');
        expect(anchored).toContain('max-height: calc(100vh - var(--agent-web-footer-height');
    });

    it('clamps the compact status rail to two wrapped rows', () => {
        const status = ruleBody('#agent-console .console-status-panel .status-line');
        expect(status).toContain('-webkit-line-clamp: 2');
        expect(status).toContain('white-space: normal');
    });

    it('stretches routed console pages so the dock sits at the viewport bottom', () => {
        expect(ruleBody('.agent-web-shell-body > router-outlet')).toContain('display: flex');
        expect(ruleBody('.agent-web-shell-body').includes('overflow: hidden')).toBe(true);
        const routePage = css.match(/\.agent-web-shell-body > router-outlet > \.agent-web-route-page\s*\{([^}]*)\}/);
        expect(!!routePage).toBe(true);
        expect(routePage?.[1] || '').toContain('flex: 1 1 auto');
        expect(routePage?.[1] || '').toContain('min-height: 0');
        expect(routePage?.[1] || '').toContain('overflow: auto');
        expect(routePage?.[1] || '').not.toContain('padding: 0');
    });

    it('renders the settings page as a static route surface instead of an overlay', () => {
        const page = ruleBody('#agent-console .settings-page');
        expect(page).toContain('position: static');
        expect(page).not.toContain('z-index: 90');
        const host = ruleBody('#agent-console .agent-web-settings-mount > agent-settings-page');
        expect(host).toContain('display: flex');
        expect(host).toContain('flex-direction: column');
        expect(host).toContain('min-height: 0');
        const opened = ruleBody('#agent-console .agent-console:has(.agent-web-settings-mount .settings-page:not([hidden]):not(.is-hidden))');
        expect(opened).toContain('display: flex');
        expect(opened).toContain('overflow: hidden');
        expect(ruleBody('#agent-console .agent-console:has(.agent-web-settings-mount .settings-page:not([hidden]):not(.is-hidden)) > :not(.agent-web-settings-mount)'))
            .toContain('display: none !important');
        expect(ruleBody('#agent-console .agent-console:has(.agent-web-settings-mount .settings-page:not([hidden]):not(.is-hidden)) > .agent-web-settings-mount'))
            .toContain('display: flex');
        expect(ruleBody('.agent-web-shell-body:has(> .agent-web-settings-mount .settings-page:not([hidden]):not(.is-hidden)) > router-outlet'))
            .toContain('display: none');
        expect(ruleBody('.agent-web-shell-body:has(> .agent-web-settings-mount .settings-page:not([hidden]):not(.is-hidden)) > .agent-web-settings-mount'))
            .toContain('display: flex');
        expect(ruleBody('.agent-web-shell-body > .agent-web-settings-mount:not(:has(.settings-page:not([hidden]):not(.is-hidden)))'))
            .toContain('display: none');
    });

    it('renders /settings as a standalone route page instead of a console overlay', () => {
        const route = ruleBody('#agent-console .agent-web-settings-page[data-settings-route]');
        expect(route).toContain('display: flex');
        expect(route).toContain('overflow: hidden');
        expect(ruleBody('#agent-console .agent-web-settings-page[data-settings-route] > .agent-web-settings-bootstrap')).toContain('display: none');
        const page = ruleBody('#agent-console .agent-web-settings-page[data-settings-route] .settings-page:not([hidden]):not(.is-hidden)');
        expect(page).toContain('position: static');
        expect(page).toContain('z-index: auto');
        expect(css).toContain('#agent-console .agent-web-settings-page[data-settings-route] .settings-page[hidden],');
        expect(ruleBody('#agent-console .agent-web-settings-page[data-settings-route] .settings-page.is-hidden')).toContain('display: none');
    });

    it('renders the browser composer toolbar and pads the status rail below it', () => {
        expect(ruleBody('#agent-console .console-input-panel .input-toolbar')).toContain('display: flex');
        const send = ruleBody('#agent-console .console-input-panel .input-tool-send');
        expect(send).toContain('border:');
        expect(send).toContain('width: 28px');
        expect(send).toContain('height: 28px');
        expect(ruleBody('#agent-console .console-status-panel')).toContain('padding: 6px 2px 10px');
    });

    it('widens the desktop composer past the reading column like OpenCode', () => {
        const bodies = ruleBodies('#agent-console .console-input-panel .input-shell').join('\n');
        expect(bodies).toContain('border-radius: 10px');
        expect(bodies).toContain('width: calc(100% + 24px)');
        expect(bodies).toContain('box-sizing: border-box');
        expect(bodies).toContain('margin-inline: -12px');
        const tool = ruleBody('#agent-console .console-input-panel .input-tool');
        expect(tool).toContain('min-height: 28px');
        expect(tool).toContain('font-size: 13px');
        expect(tool).toContain('padding: 0 11px');
    });

    it('keeps the workbench composer inside the bordered session rail', () => {
        const rail = ruleBody('#agent-console .agent-web-session-view.is-workbench > .agent-web-console-host .agent-console .console-input-panel .input-shell');
        expect(rail).toContain('width: auto');
        expect(rail).toContain('margin-left: 0');
        expect(rail).toContain('margin-right: 0');
        expect(rail).not.toContain('calc(100% + 24px)');
        expect(ruleBody('#agent-console .agent-web-session-view.is-workbench > .agent-web-console-host .agent-console'))
            .toContain('padding: 0 10px');
    });

    it('keeps build/model select popups opaque above the browser chrome reset', () => {
        const html = readFileSync(join(__dirname, '../web/index.html'), 'utf8');
        const indexCss = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] || '';
        const resetStart = indexCss.indexOf('#agent-console .console-panel:not(');
        const reset = indexCss.slice(resetStart, indexCss.indexOf('}', resetStart) + 1);
        expect(reset).toContain(':not(.select-list)');
        const popupStart = css.indexOf('#agent-console agent-select-panel .console-panel.select-list,');
        expect(popupStart).toBeGreaterThan(-1);
        const popup = css.slice(popupStart, css.indexOf('}', popupStart) + 1);
        expect(popup).toContain('background: var(--agent-web-panel) !important');
        expect(popup).toContain('border: var(--agent-theme-dialog-shell-border');
        expect(popup).toContain('box-shadow: 0 18px 48px');
        const shadowStart = css.indexOf('#agent-console agent-select-panel .console-panel.select-list,', popupStart + 1);
        expect(shadowStart).toBeGreaterThan(-1);
        const shadow = css.slice(shadowStart, css.indexOf('}', shadowStart) + 1);
        expect(shadow).toContain('box-shadow: var(--agent-web-shadow-pop)');
        const dom = new JSDOM('<!DOCTYPE html><html><head></head><body><div id="agent-console"><agent-select-panel renderregion="menu"><div class="console-panel select-list"></div></agent-select-panel></div></body></html>');
        const doc = dom.window.document;
        const style = doc.createElement('style');
        style.textContent = reset;
        doc.head.appendChild(style);
        const host = doc.getElementById('agent-console') as HTMLElement;
        const panel = doc.querySelector('.console-panel.select-list') as HTMLElement;
        host.appendChild(panel);
        expect(dom.window.getComputedStyle(panel).borderTopStyle).not.toEqual('none');
    });

    it('floats code actions over the card instead of reserving a header row', () => {
        const head = ruleBody('#agent-console .web-code-head');
        expect(head).toContain('position: absolute');
        expect(head).toContain('opacity: 0');
        expect(ruleBody('#agent-console .web-code-head > span:first-child')).toContain('clip: rect(0 0 0 0)');
        expect(css).toContain('.web-code-block:hover .web-code-head');
        expect(css).toContain('.web-code-block:focus-within .web-code-head');
        expect(css).toContain('@media (hover: none), (max-width: 720px)');
        expect(ruleBody('#agent-console .web-code-block pre')).toContain('padding: 12px');
    });

    it('anchors assistant response actions below the answer without pill chrome', () => {
        const actions = ruleBody('#agent-console .message-markdown[data-template-kind="assistant"] > .message-actions');
        expect(actions).toContain('bottom: -20px');
        expect(actions).toContain('left: 0');
        expect(actions).toContain('border: 0');
        expect(actions).toContain('background: transparent');
        expect(actions).toContain('box-shadow: none');
        expect(css).toContain('[data-template-kind="assistant"]:has(> .message-actions)');
    });

    it('renders message actions as compact icon-only buttons', () => {
        const action = ruleBody('#agent-console .message-action');
        expect(action).toContain('display: inline-flex');
        expect(action).toContain('width: 20px');
        expect(action).toContain('height: 20px');
        expect(action).toContain('padding: 0');
        expect(action).toContain('justify-content: center');
        expect(ruleBody('#agent-console .message-actions')).toContain('gap: 2px');
    });

    it('renders the OpenCode table card instead of a terminal grid', () => {
        const table = ruleBody('#agent-console .markdown-table');
        expect(table).toContain('padding: 2px');
        expect(table).toContain('box-shadow: inset 0 0 0 0.5px');
        const head = ruleBody('#agent-console .markdown-head');
        expect(head).toContain('background: transparent');
        expect(head).not.toContain('position: sticky');
        expect(ruleBody('#agent-console .markdown-head .markdown-cell')).toContain('font-weight: 500');
        expect(ruleBody('#agent-console .markdown-cell')).not.toContain('border-right');
        expect(ruleBody('#agent-console .markdown-row')).toContain('border-bottom: 1px solid');
    });

    it('renders browser blockquotes as a flat muted inset with the OpenCode rail', () => {
        const quote = ruleBody('#agent-console .message-template-assistant .message-line[data-tone="quote"]');
        expect(quote).toContain('padding-left: 8px');
        expect(quote).toContain('text-indent: 0');
        expect(quote).toContain('border-left: 1px solid');
        expect(ruleBody('#agent-console .message-template-assistant .message-line[data-tone="quote"] .message-prefix'))
            .toContain('display: none');
        const token = ruleBody('#agent-console .message-token.tone-quote');
        expect(token).toContain('color: var(--agent-web-muted)');
        expect(token).toContain('font-style: normal');
    });

    it('sizes browser headings per level and draws rules as hairlines', () => {
        expect(ruleBody('#agent-console .message-template-assistant .message-line[data-heading-level="1"]'))
            .toContain('font-size: 17px');
        expect(ruleBody('#agent-console .message-template-assistant .message-line[data-heading-level="2"]'))
            .toContain('font-size: 15px');
        expect(ruleBody('#agent-console .message-template-assistant .message-line[data-heading-level="6"]'))
            .toContain('font-size: 14px');
        const rule = ruleBody('#agent-console .message-template-assistant .message-line[data-rule="true"]');
        expect(rule).toContain('border-top: 1px solid');
        expect(ruleBody('#agent-console .message-template-assistant .message-line[data-rule="true"] .message-body'))
            .toContain('display: none');
    });

    it('gives browser lists the OpenCode gutter without shifting quotes', () => {
        expect(ruleBody('#agent-console .message-template-assistant .message-line[data-indent="2"]'))
            .toContain('padding-left: calc(16px + 2ch)');
        expect(ruleBody('#agent-console .message-template-assistant .message-line[data-indent="4"]'))
            .toContain('padding-left: calc(16px + 4ch)');
        expect(ruleBody('#agent-console .message-template-assistant .message-line[data-tone="quote"]'))
            .toContain('padding-left: 8px');
    });

    it('places browser list markers in the OpenCode gutter', () => {
        const sel = '#agent-console .message-template-assistant .message-line:is([data-list-kind="ordered"], [data-list-kind="bullet"], [data-list-kind="task"])';
        expect(ruleBody(sel)).toContain('padding-left: 32px');
        expect(ruleBody(`${sel}[data-list-depth="1"]`)).toContain('padding-left: 48px');
        expect(ruleBody(`${sel} .message-prefix`)).toContain('display: none');
        expect(ruleBody(`${sel}::before`)).toContain('content: attr(data-list-marker)');
        expect(ruleBody(`${sel}[data-list-depth="1"]::before`)).toContain('left: 28px');
    });

    it('scrolls long approval bodies inside the dialog card', () => {
        const body = ruleBody('#agent-console .console-approvals-panel .approval-body');
        expect(body).toContain('flex: 1 1 auto');
        expect(body).toContain('min-height: 0');
        expect(body).toContain('overflow: auto');
        expect(css).toContain('[renderregion="menu"] approvals-panel > .console-panel');
        expect(css).toContain('max-height: 60vh');
    });

    it('marks failed tool rows with the danger color, not only a rail', () => {
        expect(css).toContain('.message-item-block[data-semantic-kind="tool"]');
        expect(css).toContain('.message-item-block[data-status="error"] .message-status');
        expect(css).toContain('.message-item-block[data-status="error"] .message-token');
    });

    it('anchors toasts above the measured composer', () => {
        expect(ruleBody('#agent-console .console-toast-stack'))
            .toContain('bottom: calc(var(--agent-web-footer-height');
    });

    it('uses available width while respecting horizontal safe areas', () => {
        const root = ruleBodies('#agent-console').join('\n');
        expect(root).toContain('padding-left: env(safe-area-inset-left)');
        expect(root).toContain('padding-right: env(safe-area-inset-right)');
        expect(root).not.toContain('clamp(20px, 4vw, 64px)');
        expect(ruleBodies('#agent-console .agent-console').join('\n')).toContain('max-width: 744px');
    });

    it('keeps the web transcript column and composer at OpenCode density', () => {
        expect(ruleBody('#agent-console textarea.agent-input')).toContain('font-size: 13px');
        expect(ruleBody('#agent-console .console-input-panel')).toContain('padding: 14px 0');
        expect(ruleBody('#agent-console .console-input-panel .input-toolbar')).toContain('margin: 8px -7px 0');
        const user = ruleBodies('#agent-console .message-item-block[data-template-kind="user"]').join('\n');
        expect(user).toContain('max-width: min(82%, var(--agent-web-read))');
        expect(user).toContain('border-radius: 10px');
        expect(ruleBodies('#agent-console .message-template-user .message-role').join('\n')).toContain('display: none');
        expect(ruleBodies('#agent-console .message-template-assistant').join('\n')).toContain('max-width: var(--agent-web-read)');
        expect(ruleBody('#agent-console .console-input-panel .input-entry::before')).toContain('content: none');
    });

    it('wraps the session surface in a rounded panel', () => {
        const surface = ruleBodies('.agent-web-surface').join('\n');
        expect(surface).toContain('border: 1px solid var(--agent-web-border)');
        expect(surface).toContain('border-radius: 12px');
        expect(surface).toContain('overflow: hidden');
    });

    it('removes the agent-center rail and uses the full console width', () => {
        expect(css).not.toContain('.agent-web-sidebar');
        expect(ruleBody('#agent-console .agent-console')).toContain('max-width: none');
    });

    it('renders opencode-style shell tabs and a breadcrumb row', () => {
        expect(ruleBody('.agent-web-shell-tab')).toContain('border-radius: 8px');
        expect(ruleBody('.agent-web-shell-tab.is-active')).toContain('font-weight: 600');
        expect(ruleBody('.agent-web-breadcrumb')).not.toContain('border-bottom');
    });

    it('paints the page shell from the active theme', () => {
        expect(ruleBody('html[data-agent-theme]'))
            .toContain('background: var(--agent-web-bg)');
        expect(ruleBody('html[data-agent-theme] body'))
            .toContain('background: var(--agent-web-bg)');
        expect(ruleBody('html[data-agent-theme] body'))
            .toContain('color: var(--agent-web-text)');
    });

    it('keeps error, hint and focus colors readable in every theme', () => {
        for (const theme of ['dark', 'light', 'solarized', 'high-contrast', 'graphite']) {
            const panel = resolveToken(theme, 'agent-web-panel');
            const hover = resolveToken(theme, 'agent-web-hover');
            const danger = resolveToken(theme, 'agent-web-danger');
            const muted = resolveToken(theme, 'agent-web-muted');
            const focus = resolveToken(theme, 'agent-web-focus');
            for (const color of [panel, hover, danger, muted, focus]) {
                expect(color).toMatch(/^#[0-9a-f]{6}$/i);
            }
            expect(contrast(danger, panel)).toBeGreaterThanOrEqual(4.5);
            expect(contrast(muted, panel)).toBeGreaterThanOrEqual(4.5);
            expect(contrast(focus, panel)).toBeGreaterThanOrEqual(3);
            expect(contrast(focus, hover)).toBeGreaterThanOrEqual(3);
        }
    });

    it('wrapped code tokens break instead of keeping the unwrapped pre rule', () => {
        const styleFor = (wrapped: string) => {
            const dom = new JSDOM(`<!DOCTYPE html><html><head><style>${css}</style></head><body><div id="agent-console"><div class="web-code-block" data-wrapped="${wrapped}"><pre><code><span class="markdown-code-line"><span class="markdown-code-token">a-long-identifier</span></span></code></pre></div></div></body></html>`);
            const token = dom.window.document.querySelector('.markdown-code-token') as Element;
            return dom.window.getComputedStyle(token).whiteSpace;
        };
        expect(styleFor('false')).toEqual('pre');
        expect(styleFor('true')).toEqual('pre-wrap');
    });
});
