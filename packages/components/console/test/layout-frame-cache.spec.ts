import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { ConsoleElement, TuiRenderer } from '../src';

const strip = (value: string): string => value.replace(/\x1b\[[0-9;]*m/g, '');

function input(renderer: TuiRenderer, cursor: string, value: string): ConsoleElement {
    const element = renderer.createElement('input') as ConsoleElement;
    element.setAttribute('cursor', cursor);
    element.setAttribute('cursorPos', String(value.length));
    element.setAttribute('value', value);
    return element;
}

@Suite('tui layout frame cache')
export class TuiLayoutFrameCacheTest {
    @Test('moving focus between composer inputs refreshes the cursor without a tree mutation')
    focusMoveRefreshesCursor() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const first = input(renderer, 'A', 'one');
        const second = input(renderer, 'B', 'two');
        renderer.appendChild(root, first);
        renderer.appendChild(root, second);

        renderer.document.focus(first);
        const firstLines = renderer.renderToTuiLayout(root, { width: 20 }).lines.map(strip);
        expect(firstLines[0]).toContain('A');
        expect(firstLines[1]).not.toContain('B');

        // Focus is interaction state, not a tree change: the frame cache must
        // still notice that the composer cursor moved to the second input.
        renderer.document.focus(second);
        const secondLines = renderer.renderToTuiLayout(root, { width: 20 }).lines.map(strip);
        expect(secondLines[1]).toContain('B');
        expect(secondLines[0]).not.toContain('A');
    }

    @Test('a cached frame still reflects every text mutation')
    textMutationInvalidatesFrame() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const label = renderer.createElement('label') as ConsoleElement;
        const text = renderer.createText('before');
        renderer.appendChild(label, text);
        renderer.appendChild(root, label);

        const first = renderer.renderToTuiLayout(root, { width: 20 });
        expect(strip(first.lines[0] || '')).toContain('before');
        // A scroll-like repaint with no mutation reuses the snapshot.
        expect(strip(renderer.renderToTuiLayout(root, { width: 20 }).lines[0] || '')).toContain('before');

        text.textContent = 'after';
        const updated = renderer.renderToTuiLayout(root, { width: 20 });
        expect(strip(updated.lines[0] || '')).toContain('after');
        expect(strip(updated.lines[0] || '')).not.toContain('before');
    }

    @Test('a snapshot is immune to rows rewritten by the paint pass')
    paintRewritesDoNotPoisonTheSnapshot() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const label = renderer.createElement('label') as ConsoleElement;
        renderer.appendChild(label, renderer.createText('stable'));
        renderer.appendChild(root, label);

        const first = renderer.renderToTuiLayout(root, { width: 20 });
        // Hover reveal blanks reserved cells in place on the frame it paints.
        first.lines[0] = '';
        const next = renderer.renderToTuiLayout(root, { width: 20 });
        expect(strip(next.lines[0] || '')).toContain('stable');
    }
}
