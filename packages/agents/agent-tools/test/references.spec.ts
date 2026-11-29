import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { resolveReferencePath } from '../files/path-policy';
import { ReadFileTool } from '../files/read-file.tool';
import { resolveAgentReferences } from '../src/settings';

function tempDir(prefix: string): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

@Suite('named references')
export class ReferencesTest {
    @Test('resolves configured aliases and rejects escapes')
    resolves() {
        const root = tempDir('tsdi-ref-root-');
        try {
            expect(resolveReferencePath('ref://docs/api/a.md', { docs: { path: root } })).toMatchObject({
                alias: 'docs',
                rootDir: path.resolve(root),
                relativePath: 'api/a.md'
            });
            expect(resolveReferencePath('src/a.ts', { docs: { path: root } })).toBeUndefined();
            expect(() => resolveReferencePath('ref://docs/../secret', { docs: { path: path.join(root, 'docs') } })).toThrow('escapes');
            expect(() => resolveReferencePath('ref://missing/a.md', {})).toThrow("Unknown reference 'missing'");
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('read_file reads a reference and reports its ref:// path')
    async readReference() {
        const docs = tempDir('tsdi-ref-docs-');
        try {
            fs.writeFileSync(path.join(docs, 'a.txt'), 'hello\nworld\n');
            const tool = new ReadFileTool();
            const result: any = await tool.invoke({ path: 'ref://docs/a.txt' }, {
                sessionId: 's1',
                memory: {} as any,
                references: { docs: { path: docs } }
            } as any);
            expect(result.path).toEqual('ref://docs/a.txt');
            expect(result.content).toEqual('1: hello\n2: world');
        } finally {
            fs.rmSync(docs, { recursive: true, force: true });
        }
    }

    @Test('settings references resolve relative, absolute and home paths')
    sanitizesSettings() {
        const base = tempDir('tsdi-ref-base-');
        try {
            const refs = resolveAgentReferences({
                docs: './docs',
                abs: path.join(base, 'abs'),
                home: '~/notes',
                bad: 'ignored',
                'bad/alias': './x'
            }, base);
            expect(Object.keys(refs)).toEqual(['docs', 'abs', 'home', 'bad']);
            expect(refs.docs.path).toEqual(path.resolve(base, 'docs'));
            expect(refs.abs.path).toEqual(path.join(base, 'abs'));
            expect(refs.home.path).toEqual(path.join(os.homedir(), 'notes'));
        } finally {
            fs.rmSync(base, { recursive: true, force: true });
        }
    }
}
