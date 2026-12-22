import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..');
const SKIP = new Set(['node_modules', 'dist', 'lib', 'test']);

function scssFiles(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
        if (SKIP.has(name)) continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) scssFiles(path, out);
        else if (name.endsWith('.scss') && !['styles.scss', 'responsive.scss', 'plain-button.scss'].includes(name)) out.push(path);
    }
    return out;
}

@Suite('common style migration')
export class StyleManifestTest {
    @Test('widget styles live in scss files included in the global stylesheet')
    manifestCoverage() {
        const missing: string[] = [];
        const globalCss = readFileSync(join(ROOT, 'styles.css'), 'utf8');
        for (const file of scssFiles(ROOT)) {
            const dir = join(file, '..');
            const base = file.slice(dir.length + 1).replace(/\.scss$/, '');
            if (base === 'ui' || base === 'design-tokens' || base === 'overlay-backdrop') continue;
            const css = readFileSync(file, 'utf8').trim();
            if (!css || !globalCss.includes(css)) missing.push(`${file} is not included in global styles`);
        }
        expect(missing).toEqual([]);
    }

    @Test('no legacy *.styles.ts files remain')
    noLegacyStyleModules() {
        const legacy = scssFiles(ROOT).length ? readdirSync(ROOT, { recursive: true } as any) : [];
        const tsStyles: string[] = [];
        const walk = (dir: string): void => {
            for (const name of readdirSync(dir)) {
                if (SKIP.has(name)) continue;
                const path = join(dir, name);
                if (statSync(path).isDirectory()) walk(path);
                else if (name.endsWith('.styles.ts')) tsStyles.push(path);
            }
        };
        walk(ROOT);
        expect(tsStyles).toEqual([]);
        expect(legacy).toBeTruthy();
    }

    @Test('generic interactive roles share the focus ring')
    focusRing() {
        const css = readFileSync(join(ROOT, 'common/ui.scss'), 'utf8');
        for (const role of ['button', 'checkbox', 'menuitem', 'option', 'radio', 'switch', 'tab', 'treeitem']) {
            expect(css).toContain(`[role="${role}"]:focus-visible`);
        }
    }

    @Test('toast stack skin keeps hidden stacks out of layout')
    toastStackHidden() {
        const css = readFileSync(join(ROOT, 'toast/src/toast-stack.scss'), 'utf8');
        expect(css).toContain('.console-toast-stack[hidden]');
        expect(css).toContain('display: none');
        expect(css).toContain('--ui-radius');
        expect(css).toContain('data-tone="success"');
        expect(css).toContain('data-tone="error"');
        expect(css).toContain('data-tone="warning"');
    }

    @Test('clear and chip controls consume the shared affix token')
    affixToken() {
        const css = readFileSync(join(ROOT, 'common/ui.scss'), 'utf8');
        expect(css).toContain('--ui-control-affix-size');
        expect(css).toContain('.ui-field-clear');
        expect(css).toContain('.ui-select-chip-remove');
        expect(css).toContain('.ui-autocomplete-value-remove');
        expect(css).toContain('.ui-tree-select-chip-remove');
        expect(css).toContain('.ui-cascader-chip-remove');
        expect(css).toContain('.select-value-remove');
    }
}
