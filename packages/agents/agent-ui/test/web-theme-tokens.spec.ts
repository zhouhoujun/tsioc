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

    it('groups the transcript into turns and honors reduced motion', () => {
        expect(css).toContain('[data-turn-start="true"]');
        expect(css).toContain('--agent-web-turn-gap');
        expect(css).toContain('prefers-reduced-motion');
        expect(css).toContain('--agent-web-shadow-dock');
        expect(css).toContain('.web-code-block[data-wrapped="true"]');
        expect(css).toContain('.web-code-block[data-wrapped="true"] .markdown-code-token');
        expect(css).toContain('.input-entry::before');
        expect(css).toContain('0 0 0 3px color-mix(in srgb, var(--agent-web-accent) 16%, transparent)');
        expect(css).not.toContain('color: #6f8094;');
        expect(css).not.toContain('color: #c87670;');
        expect(css).toContain('color-mix(in srgb, var(--agent-web-danger) 30%, transparent)');
        expect(css).toContain('.agent-web-sidebar-row:focus-visible');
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
