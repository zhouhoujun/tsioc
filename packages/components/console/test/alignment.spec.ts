import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { TuiRenderer } from '../src';

const strip = (line: string) => line.replace(/\x1b\[[0-9;]*m/g, '');

@Suite('console text alignment')
export class ConsoleTextAlignmentTest {
    @Test('centre-aligned labels pad both sides of the viewport')
    centersLabels() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const label = renderer.createElement('label');
        label.setAttribute('style', 'text-align: center');
        renderer.appendChild(label, renderer.createText('中心'));
        renderer.appendChild(root, label);
        const lines = renderer.renderToTuiLines(root, { width: 20 }).map(strip);
        expect(lines[0]).toEqual('        中心');
    }

    @Test('an unbordered background band stays off the last terminal column')
    backgroundBandNarrow() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const band = renderer.createElement('div');
        band.setAttribute('style', 'background-color: #1b2128');
        renderer.appendChild(band, renderer.createText('band'));
        renderer.appendChild(root, band);
        const lines = renderer.renderToTuiLines(root, { width: 12 }).map(strip);
        expect(lines[0].length).toEqual(11);
    }

    @Test('width 100% opts a background band into the full terminal width')
    backgroundBandFullBleed() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const band = renderer.createElement('div');
        band.setAttribute('style', 'background-color: #1b2128; width: 100%');
        renderer.appendChild(band, renderer.createText('band'));
        renderer.appendChild(root, band);
        const lines = renderer.renderToTuiLines(root, { width: 12 }).map(strip);
        expect(lines[0].length).toEqual(12);
    }

    @Test('the brand stylesheet centres welcome lines')
    centersBrandLines() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const panel = renderer.createElement('div');
        panel.setAttribute('class', 'console-panel console-brand-panel');
        const label = renderer.createElement('label');
        label.setAttribute('class', 'brand-line');
        renderer.appendChild(label, renderer.createText('中心'));
        renderer.appendChild(panel, label);
        renderer.appendChild(root, panel);
        const lines = renderer.renderToTuiLines(root, { width: 20 }).map(strip);
        const inner = lines.find(line => line.includes('中心'))!;
        const plain = strip(inner);
        const index = plain.indexOf('中心');
        const left = index;
        const right = plain.length - (index + 4);
        expect(plain.startsWith('│')).toEqual(false);
        expect(plain.startsWith(' ')).toEqual(true);
        expect(Math.abs(left - right)).toBeLessThanOrEqual(2);
    }
}
