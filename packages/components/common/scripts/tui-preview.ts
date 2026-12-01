import { Application } from '@tsdi/core';
import { ComponentsModule } from '@tsdi/components';
import { ConsoleTemplateModule, TuiRenderer } from '@tsdi/components/console';
import {
    driveStateMatrix,
    STATE_MATRIX_COMPONENT_MODULES,
    StateMatrixHostComponent
} from './state-matrix';

export type TuiPreviewStates = Record<string, Record<string, string>>;

const escapeHtml = (value: string): string => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Keep ANSI resets while dropping the renderer's right-padding spaces. */
const trimTerminalLine = (line: string): string => line.replace(/[ \t]+((?:\x1b\[[0-9;]*m)*)$/, '$1');

const BASIC_COLORS: Record<number, string> = {
    30: '#0b1220', 31: '#f87171', 32: '#4ade80', 33: '#fbbf24',
    34: '#60a5fa', 35: '#c084fc', 36: '#22d3ee', 37: '#e2e8f0',
    90: '#64748b', 91: '#fca5a5', 92: '#86efac', 93: '#fde68a',
    94: '#93c5fd', 95: '#d8b4fe', 96: '#67e8f9', 97: '#f8fafc'
};

/** Convert the renderer's true-colour SGR stream into spans for the preview. */
export function ansiToHtml(input: string): string {
    const style = {
        fg: '',
        bg: '',
        bold: false,
        italic: false,
        underline: false,
        strike: false
    };
    const declarations = (): string[] => {
        const output: string[] = [];
        if (style.fg) { output.push(`color:${style.fg}`); }
        if (style.bg) { output.push(`background:${style.bg}`); }
        if (style.bold) { output.push('font-weight:700'); }
        if (style.italic) { output.push('font-style:italic'); }
        if (style.underline || style.strike) {
            output.push(`text-decoration:${[style.underline ? 'underline' : '', style.strike ? 'line-through' : ''].filter(Boolean).join(' ')}`);
        }
        return output;
    };
    const append = (text: string): string => {
        if (!text) { return ''; }
        const rules = declarations();
        return rules.length ? `<span style="${rules.join(';')}">${escapeHtml(text)}</span>` : escapeHtml(text);
    };
    const applySgr = (codes: number[]): void => {
        for (let index = 0; index < codes.length; index += 1) {
            const code = codes[index];
            if (code === 0) {
                style.fg = ''; style.bg = ''; style.bold = false;
                style.italic = false; style.underline = false; style.strike = false;
            } else if (code === 1) {
                style.bold = true;
            } else if (code === 3) {
                style.italic = true;
            } else if (code === 4) {
                style.underline = true;
            } else if (code === 9) {
                style.strike = true;
            } else if (code === 22) {
                style.bold = false;
            } else if (code === 23) {
                style.italic = false;
            } else if (code === 24) {
                style.underline = false;
            } else if (code === 29) {
                style.strike = false;
            } else if (code === 39) {
                style.fg = '';
            } else if (code === 49) {
                style.bg = '';
            } else if (code === 38 && codes[index + 1] === 2) {
                style.fg = `rgb(${codes[index + 2] || 0},${codes[index + 3] || 0},${codes[index + 4] || 0})`;
                index += 4;
            } else if (code === 48 && codes[index + 1] === 2) {
                style.bg = `rgb(${codes[index + 2] || 0},${codes[index + 3] || 0},${codes[index + 4] || 0})`;
                index += 4;
            } else if (BASIC_COLORS[code]) {
                style.fg = BASIC_COLORS[code];
            }
        }
    };

    let output = '';
    let cursor = 0;
    const pattern = /\x1b\[([0-9;]*)([A-Za-z])/g;
    for (let match = pattern.exec(input); match; match = pattern.exec(input)) {
        output += append(input.slice(cursor, match.index));
        cursor = match.index + match[0].length;
        if (match[2] === 'm') {
            const codes = match[1] ? match[1].split(';').map(value => Number(value) || 0) : [0];
            applySgr(codes);
        }
    }
    output += append(input.slice(cursor));
    return output;
}

/**
 * Renders the shared state fixture with the real console renderer.
 *
 * The playground embeds the resulting terminal text instead of inventing a
 * separate TUI mock, so component selection/state/density always describe the
 * same tree that the HTML preview renders.
 */
export async function renderTuiPreview(selectors: readonly string[]): Promise<TuiPreviewStates> {
    const ctx = await Application.run(StateMatrixHostComponent, {
        deps: [
            ConsoleTemplateModule,
            ComponentsModule,
            ...STATE_MATRIX_COMPONENT_MODULES
        ]
    });
    const rootRef = (ctx as any).runners.getRef(StateMatrixHostComponent);
    const renderer = new TuiRenderer();
    const states: TuiPreviewStates = {};
    await driveStateMatrix(rootRef, (state, root) => {
        const components: Record<string, string> = {};
        for (const selector of selectors) {
            const node = root.querySelector(selector);
            components[selector] = node
                ? ansiToHtml(renderer.renderToTuiLines(node, { width: 72 }).map(trimTerminalLine).join('\n'))
                : '';
        }
        states[state] = components;
    });
    return states;
}
