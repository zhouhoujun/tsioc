import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { renderPlaygroundHtml } from '../scripts/render-playground';
import { STATE_MATRIX_STATES } from '../scripts/state-matrix';

@Suite('common component playground')
export class PlaygroundTest {
    @Test('generated playground exposes every component, state and theme control')
    async renders() {
        const html = await renderPlaygroundHtml();
        expect(html).toContain('id="component-filter"');
        expect(html).toContain('id="state-filter"');
        expect(html).toContain('id="theme-filter"');
        expect(html).toContain('id="density-toggle"');
        expect(html).toContain('id="accent-picker"');
        expect(html).toContain('id="preset-filter"');
        expect(html).toContain("presets =");
        expect(html).toContain('id="radius-range"');
        expect(html).toContain('id="preview"');
        expect(html).toContain('id="copy-link"');
        expect(html).toContain('new URLSearchParams');
        expect(html).toContain('history.replaceState');
        expect(html).toContain('catalog-states.html');
        expect(html).toContain('catalog.html');
        for (const state of STATE_MATRIX_STATES) {
            expect(html).toContain(`template id="state-${state}"`);
        }
        expect(html).toContain('ui-autocomplete');
        expect(html).toContain('.select-list');
        expect(html).toContain('.ui-data-table');
        expect(html).not.toContain('undefined');
    }
}
