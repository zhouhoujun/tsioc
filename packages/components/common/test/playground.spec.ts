import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { renderPlaygroundHtml } from '../scripts/render-playground';
import { STATE_MATRIX_STATES } from '../scripts/state-matrix';
import { ansiToHtml } from '../scripts/tui-preview';
import { PLAYGROUND_COMPONENTS } from '../catalog/playground';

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
        expect(html).toContain('id="control-height"');
        expect(html).toContain('id="control-pad"');
        expect(html).toContain('id="copy-tokens"');
        expect(html).toContain('controlHeight');
        expect(html).toContain('controlPad');
        expect(html).toContain('--ui-control-height');
        expect(html).toContain('function tokenText()');
        expect(html).toContain('id="preview"');
        expect(html).toContain('id="tui-preview"');
        expect(html).toContain('id="view-dom"');
        expect(html).toContain('id="view-tui"');
        expect(html).toContain('data-view="tui"');
        expect(html).toContain('copy-link');
        expect(html).toContain('new URLSearchParams');
        expect(html).toContain('history.replaceState');
        expect(html).toContain('catalog-states.html');
        expect(html).toContain('catalog.html');
        for (const state of STATE_MATRIX_STATES) {
            expect(html).toContain(`template id="state-${state}"`);
            expect(html).toContain(`template id="tui-state-${state}"`);
        }
        for (const component of PLAYGROUND_COMPONENTS) {
            expect(html).toContain(`data-selector="${component.selector}"`);
        }
        expect(html).toContain('data-selector=".ui-data-table"');
        expect(html).toContain('tuiPreview.innerHTML = tuiNode.innerHTML');
        expect(html).toContain('ui-autocomplete');
        expect(html).toContain('.select-list');
        expect(html).toContain('.ui-data-table');
        expect(html).toContain('╭');
        expect(html).toContain('style="color:rgb(');
        expect(html).not.toContain('undefined');
    }

    @Test('terminal ANSI is escaped into preview spans')
    ansiPreview() {
        const html = ansiToHtml('\x1b[1m\x1b[38;2;1;2;3m<Hello>\x1b[0m');
        expect(html).toContain('font-weight:700');
        expect(html).toContain('color:rgb(1,2,3)');
        expect(html).toContain('&lt;Hello&gt;');
        expect(ansiToHtml('plain')).toEqual('plain');
    }
}
