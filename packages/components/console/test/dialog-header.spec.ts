import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { TuiRenderer, TuiTerminalSurface } from '../src';

const strip = (line: string) => line.replace(/\x1b\[[0-9;]*m/g, '');

@Suite('console dialog layout')
export class ConsoleDialogLayoutTest {
    @Test('the close affordance sits on the dialog header top-right corner')
    closeFoldsIntoFrame() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const panel = renderer.createElement('div');
        panel.setAttribute('class', 'console-panel dialog-panel dialog-w-40');
        panel.setAttribute('renderRegion', 'dialog');
        const close = renderer.createElement('label');
        close.setAttribute('class', 'dialog-close');
        close.setAttribute('data-cell-width', '2');
        close.addEventListener('click', () => undefined);
        renderer.appendChild(close, renderer.createText('✕'));
        renderer.appendChild(panel, close);
        for (const [className, text] of [
            ['dialog-title', '状态 7 行 · 1-7'],
            ['dialog-line', '会话：chat6b2d869765b3f817e3688da581c169ec'],
            ['dialog-hint', 'esc 关闭 · ↑↓ 滚动']
        ]) {
            const label = renderer.createElement('label');
            label.setAttribute('class', className);
            renderer.appendChild(label, renderer.createText(text));
            renderer.appendChild(panel, label);
        }
        renderer.appendChild(root, panel);
        const surface = new TuiTerminalSurface({ renderer, root, width: 70, height: 20, output: { write() { } } });
        try {
            surface.render();
            const rawTitleRow = surface.lastRenderedLines.find(line => line.includes('状态 7 行')) || '';
            // The card is a filled panel with the web dialog palette.
            expect(rawTitleRow).toContain('48;2;26;26;26');
            const rendered = surface.lastRenderedLines.map(strip);
            // No simulated frame: the filled block is the boundary, and the
            // close shares the header row with the title, right-aligned.
            expect(rendered.every(line => !/[╭╮╰╯│]/.test(line))).toEqual(true);
            const closeRow = rendered.findIndex(line => line.includes('✕'));
            const titleRow = rendered.findIndex(line => line.includes('状态 7 行'));
            expect(closeRow).toBeGreaterThanOrEqual(0);
            expect(titleRow).toEqual(closeRow);
            expect(rendered[closeRow].includes('状态 7 行')).toEqual(true);
            expect(rendered[closeRow].trimEnd().endsWith('✕')).toEqual(true);
            expect(rendered.filter(line => line.includes('✕')).length).toEqual(1);
            // The close gets one blank row below the top edge and sits one
            // column from the panel border instead of hugging the edge.
            expect(closeRow).toBeGreaterThanOrEqual(1);
            expect(rendered[closeRow - 1].trim()).toEqual('');
            const target = surface.clickTargets.find((item: any) => item.node === close);
            expect(target?.y).toEqual(closeRow);
            expect(target?.width).toEqual(2);
            expect(target?.x).toEqual(52);
            expect((target?.x || 0) + (target?.width || 0)).toEqual(54);
        } finally {
            surface.destroy();
        }
    }

    @Test('a span close folds into the header row and aligns to the right edge')
    spanCloseFoldsIntoHeader() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const panel = renderer.createElement('div');
        panel.setAttribute('class', 'console-panel select-list dialog-w-40');
        panel.setAttribute('renderRegion', 'dialog');
        const close = renderer.createElement('span');
        close.setAttribute('class', 'dialog-close');
        close.setAttribute('data-cell-width', '2');
        close.addEventListener('click', () => undefined);
        renderer.appendChild(close, renderer.createText('✕'));
        renderer.appendChild(panel, close);
        const title = renderer.createElement('label');
        title.setAttribute('class', 'select-title');
        renderer.appendChild(title, renderer.createText('Security level'));
        renderer.appendChild(panel, title);
        renderer.appendChild(root, panel);
        const surface = new TuiTerminalSurface({ renderer, root, width: 70, height: 20, output: { write() { } } });
        try {
            surface.render();
            const rendered = surface.lastRenderedLines.map(strip);
            const closeRow = rendered.findIndex(line => line.includes('✕'));
            const titleRow = rendered.findIndex(line => line.includes('Security level'));
            expect(closeRow).toEqual(titleRow);
            expect(rendered[closeRow].trimEnd().endsWith('✕')).toEqual(true);
            const target = surface.clickTargets.find((item: any) => item.node === close);
            expect(target?.y).toEqual(closeRow);
            expect(target?.x).toBeGreaterThan(rendered[closeRow].indexOf('Security level') + 10);
            expect(target?.width).toEqual(2);
        } finally {
            surface.destroy();
        }
    }

    @Test('a title that reaches the close column wraps before the close on the header row')
    longTitleWrapsBeforeCloseRow() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const panel = renderer.createElement('div');
        panel.setAttribute('class', 'console-panel dialog-panel dialog-w-40');
        panel.setAttribute('renderRegion', 'dialog');
        const close = renderer.createElement('label');
        close.setAttribute('class', 'dialog-close');
        close.setAttribute('data-cell-width', '2');
        close.addEventListener('click', () => undefined);
        renderer.appendChild(close, renderer.createText('✕'));
        renderer.appendChild(panel, close);
        const title = renderer.createElement('label');
        title.setAttribute('class', 'dialog-title');
        renderer.appendChild(title, renderer.createText('X'.repeat(36)));
        renderer.appendChild(panel, title);
        renderer.appendChild(root, panel);
        const surface = new TuiTerminalSurface({ renderer, root, width: 70, height: 20, output: { write() { } } });
        try {
            surface.render();
            const rendered = surface.lastRenderedLines.map(strip);
            const closeRow = rendered.findIndex(line => line.includes('✕'));
            const titleRows = rendered
                .map((line, index) => (line.includes('X') ? index : -1))
                .filter((index: number) => index >= 0);
            // The close stays in the top-right header corner; the title wraps
            // inside the remaining header width instead of pushing it away.
            expect(closeRow).toBeGreaterThanOrEqual(0);
            expect(titleRows[0]).toEqual(closeRow);
            expect(rendered[closeRow].trimEnd().endsWith('✕')).toEqual(true);
            expect(rendered.join('\n').match(/X/g)?.length).toEqual(36);
            const target = surface.clickTargets.find((item: any) => item.node === close);
            expect(target?.y).toEqual(closeRow);
            expect(target?.width).toEqual(2);
        } finally {
            surface.destroy();
        }
    }

    @Test('the dialog scrims the session behind it and restores the transcript on close')
    dialogScrimsTranscript() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const transcript = renderer.createElement('div');
        transcript.setAttribute('style', 'color:#e5e5e5;background-color:#242424;width:100%');
        const message = renderer.createElement('label');
        renderer.appendChild(message, renderer.createText('session row'));
        renderer.appendChild(transcript, message);
        renderer.appendChild(root, transcript);
        const panel = renderer.createElement('div');
        panel.setAttribute('class', 'console-panel dialog-panel dialog-w-40');
        panel.setAttribute('renderRegion', 'dialog');
        const close = renderer.createElement('label');
        close.setAttribute('class', 'dialog-close');
        close.setAttribute('data-cell-width', '2');
        close.addEventListener('click', () => undefined);
        renderer.appendChild(close, renderer.createText('✕'));
        renderer.appendChild(panel, close);
        const title = renderer.createElement('label');
        title.setAttribute('class', 'dialog-title');
        renderer.appendChild(title, renderer.createText('Dialog title'));
        renderer.appendChild(panel, title);
        renderer.appendChild(root, panel);
        const surface = new TuiTerminalSurface({ renderer, root, width: 60, height: 12, output: { write() { } } });
        try {
            surface.render();
            const open = surface.lastRenderedLines;
            const sessionRow = open.find(line => strip(line).includes('session row')) || '';
            expect(sessionRow).toContain('48;2;8;8;8');
            expect(sessionRow).toContain('38;2;96;96;96');
            const titleRow = open.find(line => strip(line).includes('Dialog title')) || '';
            expect(titleRow).toContain('48;2;26;26;26');
            expect(strip(titleRow).trimEnd().endsWith('✕')).toEqual(true);

            renderer.removeChild(root, panel);
            surface.render();
            const restored = surface.lastRenderedLines.find(line => strip(line).includes('session row')) || '';
            expect(restored).toContain('48;2;36;36;36');
            expect(restored).toContain('38;2;229;229;229');
            expect(restored).not.toContain('48;2;8;8;8');
        } finally {
            surface.destroy();
        }
    }

    @Test('the dialog is a full-width filled block without a simulated frame')
    dialogBlockNoFrame() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const panel = renderer.createElement('div');
        panel.setAttribute('class', 'console-panel dialog-panel');
        panel.setAttribute('renderRegion', 'dialog');
        const title = renderer.createElement('label');
        title.setAttribute('class', 'dialog-title');
        renderer.appendChild(title, renderer.createText('Flat block'));
        renderer.appendChild(panel, title);
        renderer.appendChild(root, panel);
        const surface = new TuiTerminalSurface({ renderer, root, width: 24, height: 10, output: { write() { } } });
        try {
            const sm: any = (renderer as any).getStyleMap(panel);
            surface.render();
            const raw = surface.lastRenderedLines;
            const row = raw.find(line => strip(line).includes('Flat block')) || '';
            // The background band spans the whole surface width; the body text
            // starts inside its padding and no frame glyph is painted.
            expect(strip(row).length).toEqual(24);
            expect(strip(row)).not.toMatch(/[╭╮╰╯│]/);
            expect(row).toContain('\x1b[48;2;26;26;26m');
        } finally {
            surface.destroy();
        }
    }

    @Test('a plain close button draws no bracketed chrome')
    plainButtonFoldsIntoFrame() {
        const renderer = new TuiRenderer();
        const root = renderer.createElement('div');
        const panel = renderer.createElement('div');
        panel.setAttribute('class', 'console-panel dialog-panel dialog-w-40');
        panel.setAttribute('renderRegion', 'dialog');
        const close = renderer.createElement('button');
        close.setAttribute('class', 'dialog-close ui-plain-button');
        close.setAttribute('data-plain', 'true');
        close.setAttribute('data-cell-width', '2');
        close.addEventListener('click', () => undefined);
        renderer.appendChild(close, renderer.createText('✕'));
        renderer.appendChild(panel, close);
        const title = renderer.createElement('label');
        title.setAttribute('class', 'dialog-title');
        renderer.appendChild(title, renderer.createText('Confirm action'));
        renderer.appendChild(panel, title);
        renderer.appendChild(root, panel);
        const surface = new TuiTerminalSurface({ renderer, root, width: 70, height: 20, output: { write() { } } });
        try {
            surface.render();
            const rendered = surface.lastRenderedLines.map(strip);
            expect(rendered.some(line => line.includes('[ ✕ ]'))).toEqual(false);
            const closeRow = rendered.findIndex(line => line.includes('✕'));
            expect(closeRow).toBeGreaterThanOrEqual(0);
            expect(rendered.every(line => !/[╭╮╰╯│]/.test(line))).toEqual(true);
            expect(rendered.filter(line => line.includes('✕')).length).toEqual(1);
            const target = surface.clickTargets.find((item: any) => item.node === close);
            expect(target?.y).toEqual(closeRow);
            expect(target?.width).toEqual(2);
        } finally {
            surface.destroy();
        }
    }

    @Test('native scrollback composites the dialog over the visible window and restores it on close')
    scrollbackOverlayRestoresRows() {
        const transcript = Array.from({ length: 30 }, (_value, index) => `t${index + 1}`);
        const footer = ['status', '> input', 'meta'];
        const dialog = ['╭dialog──────────╮', 'Security level', 'opt one', 'opt two', '╰────────────────╯'];
        let lines = [...transcript, ...dialog, ...footer];
        let regions = [
            { id: 'transcript', startRow: 0, endRow: transcript.length },
            { id: 'dialog', startRow: transcript.length, endRow: transcript.length + dialog.length },
            { id: 'footer', startRow: transcript.length + dialog.length, endRow: lines.length }
        ];
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => ({ lines, regions, cursorTargets: [], clickTargets: [] }) } as any,
            root: { addEventListener() { }, removeEventListener() { } } as any,
            width: 40,
            height: 10,
            nativeScrollback: true,
            output: { write: () => undefined },
            scheduler: task => task()
        });
        try {
            surface.render();
            const rendered = surface.lastRenderedLines.map(strip);
            // The popup is an overlay: the stream keeps its own row count and
            // the dialog floats inside the visible window above the composer.
            expect(rendered.length).toEqual(transcript.length + footer.length);
            const boxRow = rendered.findIndex(line => line.includes('Security level'));
            const inputRow = rendered.findIndex(line => line.includes('> input'));
            expect(boxRow).toBeGreaterThanOrEqual(transcript.length + footer.length - 10);
            expect(inputRow).toBeGreaterThan(boxRow);

            // Closing the dialog repaints the transcript rows it covered.
            lines = [...transcript, ...footer];
            regions = [
                { id: 'transcript', startRow: 0, endRow: transcript.length },
                { id: 'footer', startRow: transcript.length, endRow: lines.length }
            ];
            surface.render();
            const restored = surface.lastRenderedLines.map(strip);
            expect(restored.some(line => line.includes('Security level'))).toEqual(false);
            expect(restored.length).toEqual(transcript.length + footer.length);
            expect(restored[0]).toEqual('t1');
            expect(restored[transcript.length - 1]).toEqual('t30');
        } finally {
            surface.destroy();
        }
    }

    @Test('a dialog taller than the space above the composer never overwrites the header')
    async keepsHeaderVisible() {
        const dialog = ['╭dialog────────────╮', ...Array.from({ length: 6 }, (_value, index) => `d${index + 1}`), '╰──────────────────╯'];
        const lines = ['tabbar', 't1', 't2', ...dialog, 'status', 'input a', 'input b', 'meta'];
        const regions = [
            { id: 'header', startRow: 0, endRow: 1 },
            { id: 'transcript', startRow: 1, endRow: 3 },
            { id: 'dialog', startRow: 3, endRow: 3 + dialog.length },
            { id: 'footer', startRow: 3 + dialog.length, endRow: lines.length }
        ];
        const surface = new TuiTerminalSurface({
            renderer: { renderToTuiLayout: () => ({ lines, regions, cursorTargets: [], clickTargets: [] }) } as any,
            root: { addEventListener() { }, removeEventListener() { } } as any,
            width: 40,
            height: 12,
            nativeScrollback: false,
            scrollViewport: true,
            output: { write: () => undefined },
            scheduler: task => task()
        });
        try {
            surface.render();
            const rendered = surface.lastRenderedLines.map(strip);
            expect(rendered.length).toEqual(12);
            // The header keeps its own row; the dialog starts below it and never
            // overwrites the header columns.
            expect(rendered[0]).toEqual('tabbar');
            const dialogRow = rendered.findIndex(line => line.includes('╭dialog'));
            expect(dialogRow).toBeGreaterThanOrEqual(1);
        } finally {
            surface.destroy();
        }
    }
}
