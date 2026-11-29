import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { ToolRegistry } from '@tsdi/agent';
import { resolveCliConfig } from '../src/config';
import { runAgentRpcApplication } from '../src/run-command';

function tempDir(prefix: string): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

@Suite('reference configuration')
export class ReferenceConfigTest {
    @Test('settings references resolve against the workspace')
    resolvesConfig() {
        const root = tempDir('tsdi-ref-cli-root-');
        const workspace = tempDir('tsdi-ref-cli-ws-');
        try {
            fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({
                references: { docs: { path: './docs', description: 'Product docs' } }
            }));
            const resolved = resolveCliConfig({ root, workspace });
            expect(resolved.references).toEqual({
                docs: { path: path.join(workspace, 'docs'), description: 'Product docs' }
            });
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('runtime tool context carries references into read_file')
    async runtimeInvoke() {
        const root = tempDir('tsdi-ref-run-root-');
        const workspace = tempDir('tsdi-ref-run-ws-');
        const docs = tempDir('tsdi-ref-run-docs-');
        try {
            fs.writeFileSync(path.join(docs, 'a.txt'), 'from reference\n');
            const ctx = await runAgentRpcApplication(
                { root, workspace, provider: 'echo', model: 'echo' },
                { workspace, references: { docs: { path: docs } } }
            );
            try {
                const registry = ctx.get(ToolRegistry);
                await registry.activateTool('s1', 'read_file');
                const result: any = await registry.invoke('read_file', { path: 'ref://docs/a.txt' }, 's1', 'local-system');
                expect(result.path).toEqual('ref://docs/a.txt');
                expect(result.content).toEqual('1: from reference');
            } finally {
                await ctx.close();
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
            fs.rmSync(workspace, { recursive: true, force: true });
            fs.rmSync(docs, { recursive: true, force: true });
        }
    }
}
