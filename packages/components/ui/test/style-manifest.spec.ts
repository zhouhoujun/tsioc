import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { COMMON_STYLE_ENTRIES, COMMON_WIDGET_CSS } from '../src/style-manifest';
import { TOAST_STACK_CSS } from '../toast/src/toast-stack.styles';
import { UI_CSS } from '../src/ui.styles';

const ROOT = join(__dirname, '..');

function styleFiles(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name === 'dist' || name === 'lib' || name === 'test') {
            continue;
        }
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
            styleFiles(path, out);
        } else if (name.endsWith('.styles.ts')) {
            out.push(path);
        }
    }
    return out;
}

@Suite('common style manifest')
export class StyleManifestTest {
    @Test('every component stylesheet is registered in the shared manifest')
    manifestCoverage() {
        const missing: string[] = [];
        for (const file of styleFiles(ROOT)) {
            const module = require(file) as Record<string, unknown>;
            for (const [name, value] of Object.entries(module)) {
                if (!name.endsWith('_CSS') || typeof value !== 'string') {
                    continue;
                }
                if (!COMMON_WIDGET_CSS.includes(value)) {
                    missing.push(`${file}:${name}`);
                }
            }
        }
        expect(missing).toEqual([]);
    }

    @Test('manifest ids are unique and non-empty')
    manifestIds() {
        const ids = COMMON_STYLE_ENTRIES.map(entry => entry.id);
        expect(ids.every(Boolean)).toEqual(true);
        expect(new Set(ids).size).toEqual(ids.length);
    }

    @Test('generic interactive roles share the focus ring')
    focusRing() {
        for (const role of ['button', 'checkbox', 'menuitem', 'option', 'radio', 'switch', 'tab', 'treeitem']) {
            expect(UI_CSS).toContain(`[role="${role}"]:focus-visible`);
        }
    }

    @Test('toast stack skin keeps hidden stacks out of layout')
    toastStackHidden() {
        expect(TOAST_STACK_CSS).toContain('.console-toast-stack[hidden]');
        expect(TOAST_STACK_CSS).toContain('display: none');
        expect(TOAST_STACK_CSS).toContain('--ui-radius');
        expect(TOAST_STACK_CSS).toContain('data-tone="success"');
        expect(TOAST_STACK_CSS).toContain('data-tone="error"');
        expect(TOAST_STACK_CSS).toContain('data-tone="warning"');
        expect(COMMON_STYLE_ENTRIES.some(entry => entry.id === 'toast-stack')).toEqual(true);
    }

    @Test('clear and chip controls consume the shared affix token')
    affixToken() {
        expect(UI_CSS).toContain('--ui-control-affix-size');
        expect(UI_CSS).toContain('.ui-field-clear');
        expect(UI_CSS).toContain('.ui-select-chip-remove');
        expect(UI_CSS).toContain('.ui-autocomplete-value-remove');
        expect(UI_CSS).toContain('.ui-tree-select-chip-remove');
        expect(UI_CSS).toContain('.ui-cascader-chip-remove');
        expect(UI_CSS).toContain('.select-value-remove');
    }
}
