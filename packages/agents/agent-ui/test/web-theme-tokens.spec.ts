import expect = require('expect');
import { readFileSync } from 'fs';
import { join } from 'path';
import { JSDOM } from 'jsdom';

/** Keep common widgets embedded in the web console on the console theme. */
describe('Web console common token bridge', () => {
    const css = readFileSync(join(__dirname, '../web/console.css'), 'utf8');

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
        expect(ruleBody('#agent-console agent-console-select-panel .select-error'))
            .toContain('color: var(--agent-web-danger)');
        expect(ruleBody('#agent-console textarea.agent-input::placeholder'))
            .toContain('color: var(--agent-web-muted)');
        const errorCard = ruleBody('#agent-console .message-template-error');
        expect(errorCard).toContain('border: 1px solid color-mix(in srgb, var(--agent-web-danger) 30%, transparent)');
        expect(errorCard).toContain('background: color-mix(in srgb, var(--agent-web-danger) 6%, transparent) !important');
        expect(ruleBody('#agent-console .console-input-panel .input-shell:focus-within'))
            .toContain('color-mix(in srgb, var(--agent-web-focus) 16%, transparent)');
        expect(css).toContain('.agent-web-sidebar-more:focus-visible');
        expect(ruleBody('.agent-web-sidebar-input:focus'))
            .toContain('box-shadow: 0 0 0 2px color-mix(in srgb, var(--agent-web-focus) 22%, transparent)');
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
    });

    it('keeps the settings popup above the sidebar chrome', () => {
        expect(ruleBody('#agent-console .settings-page')).toContain('z-index: 90');
    });

    it('renders the browser composer toolbar and pads the status rail below it', () => {
        expect(ruleBody('#agent-console .console-input-panel .input-toolbar')).toContain('display: flex');
        expect(ruleBody('#agent-console .console-input-panel .input-tool-send')).toContain('border:');
        expect(ruleBody('#agent-console .console-status-panel')).toContain('padding: 6px 2px 10px');
    });

    it('keeps the table header sticky against the transcript scrollport', () => {
        expect(ruleBodies('#agent-console .markdown-head').join('\n')).toContain('position: sticky');
        // `overflow-x: auto` on the table would become the sticky scrollport
        // and the header would scroll away with the transcript.
        expect(ruleBodies('#agent-console .markdown-table').join('\n')).not.toContain('overflow-x: auto');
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

    it('hides the legacy left rail and uses the full console width', () => {
        expect(css).toContain('body[data-agent-sidebar] .agent-web-sidebar,');
        expect(css).toContain('display: none !important');
        expect(ruleBody('#agent-console .agent-console')).toContain('max-width: none');
    });

    it('renders opencode-style shell tabs and a breadcrumb row', () => {
        expect(ruleBody('.agent-web-shell-tab')).toContain('border-radius: 8px');
        expect(ruleBody('.agent-web-shell-tab.is-active')).toContain('font-weight: 600');
        expect(ruleBody('.agent-web-breadcrumb')).toContain('border-bottom: 1px solid var(--agent-web-border)');
    });

    it('renders session tabs as clean blocks without left or bottom borders', () => {
        expect(ruleBodies('#agent-console tab-bar .tab-bar').join('\n'))
            .toContain('border-bottom: 0');
        expect(lastRuleBody('#agent-console tab-bar .tab'))
            .toContain('border: 0');
        const selected = ruleBody('#agent-console tab-bar .tab[aria-selected="true"]');
        expect(selected).toContain('background: var(--agent-web-hover)');
        expect(selected).toContain('box-shadow: none');
        expect(selected).not.toContain('border-left');
        expect(selected).not.toContain('border-bottom');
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
        for (const theme of ['dark', 'light', 'solarized', 'high-contrast']) {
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
