import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { renderExamplesHtml } from '../scripts/render-examples';
import { PLAYGROUND_COMPONENTS } from '../catalog/playground';

@Suite('common component examples')
export class ExamplesTest {
    @Test('renders DOM and TUI fixtures with keyboard, ARIA and catalog links')
    async renders() {
        const html = await renderExamplesHtml();
        expect(html).toContain('<!DOCTYPE html>');
        expect(html).toContain('@tsdi/components/common examples');
        expect(html).toContain('href="./playground.html"');
        expect(html).toContain('href="./catalog.html"');
        expect(html).toContain('href="./catalog-states.html"');
        for (const component of PLAYGROUND_COMPONENTS) {
            expect(html).toContain(`id="example-${component.id}"`);
            expect(html).toContain(`href="#example-${component.id}"`);
            expect(html).toContain(`playground.html?component=${component.id}`);
            expect(html).toContain(`data-name="${component.label.toLowerCase()}"`);
        }
        expect(html).toContain('Renderer-neutral action button.');
        expect(html).toContain('Tab/Shift+Tab: move between interactive headers/cells');
        expect(html).toContain('<strong>DOM</strong>');
        expect(html).toContain('<strong>TUI</strong>');
        expect(html).toContain('class="tui"');
        expect(html).toContain('state-bar');
        expect(html).toContain('state-links');
        expect(html).toContain('playground.html?component=select&amp;state=readonly');
        expect(html).toContain('state-panel');
        expect(html).toContain('data-example-state="readonly"');
        expect(html).toContain('id="example-select-state-readonly"');
        expect(html).toContain('id="example-datatable-state-empty"');
        expect(html).toContain('aria-pressed="false"');
        expect(html).toContain('panel.hidden = !match');
        expect(html).toContain('location.hash');
        expect(html).toContain('history.replaceState');
        expect(html).toContain('applyHash');
        expect(html).toContain('hashchange');
        expect(html).toContain('data-example-theme="dark"');
        expect(html).toContain('function setTheme(theme, updateUrl)');
        expect(html).toContain("url.searchParams.set('theme', theme)");
        expect(html).toContain('location.pathname + location.search');
        expect(html).toContain('╭');
        expect(html).not.toContain('undefined');
    }
}
