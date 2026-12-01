import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { COMMON_STYLE_ENTRIES, COMMON_WIDGET_CSS } from '../src/style-manifest';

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
}
