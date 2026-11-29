import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { pathToFileURL } from 'url';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { readWorkspacePlugins } from '../src/plugin-config';
import { loadAgentPlugins, resolvePluginEntry } from '../src/plugin-loader';

function tempWorkspace(): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-plugin-load-'));
}

function writePlugin(workspace: string, body: string): void {
    fs.mkdirSync(path.join(workspace, 'plugins'), { recursive: true });
    fs.writeFileSync(path.join(workspace, 'plugins', 'demo.js'), body);
}

@Suite('plugin loading')
export class PluginLoaderTest {
    @Test('loads workspace entry modules and normalizes tools/hooks/config')
    async loadsEntry() {
        const workspace = tempWorkspace();
        try {
            writePlugin(workspace, `module.exports = {
                tools: [
                    { name: 'hello', description: 'say hello', invoke: async () => 'hi' },
                    { name: 'legacy', description: 'execute tool', execute: async input => 'legacy:' + input }
                ],
                hooks: { beforeTool: [{ type: 'function', name: 'audit' }] },
                config: { remote: 2 }
            };`);
            const [plugin] = await loadAgentPlugins([
                { id: 'demo', entry: './plugins/demo.js', config: { local: 1 } }
            ], workspace);
            expect(plugin.error).toBeUndefined();
            expect(plugin.toolsAdd?.map(tool => tool.name)).toEqual(['hello', 'legacy']);
            expect(await plugin.toolsAdd![0].invoke({}, {} as any)).toEqual('hi');
            expect(await plugin.toolsAdd![1].invoke('x', {} as any)).toEqual('legacy:x');
            expect((plugin.hooks as any).beforeTool[0].name).toEqual('audit');
            expect(plugin.config).toEqual({ remote: 2, local: 1 });
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('keeps a failed entry configured and reports the error')
    async reportsFailure() {
        const workspace = tempWorkspace();
        try {
            const [plugin] = await loadAgentPlugins([{ id: 'broken', entry: './plugins/missing.js' }], workspace);
            expect(plugin.id).toEqual('broken');
            expect(plugin.entry).toEqual('./plugins/missing.js');
            expect(plugin.error).toBeTruthy();
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('skips disabled plugins and resolves relative entries to file URLs')
    async disabled() {
        const workspace = tempWorkspace();
        try {
            const [plugin] = await loadAgentPlugins([{ id: 'off', entry: './plugins/demo.js', enabled: false }], workspace);
            expect(plugin.toolsAdd).toBeUndefined();
            expect(plugin.error).toBeUndefined();
            expect(resolvePluginEntry('./plugins/demo.js', workspace)).toEqual(
                pathToFileURL(path.join(workspace, 'plugins', 'demo.js')).href
            );
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('reads workspace plugin manifests without breaking on malformed files')
    async readsManifests() {
        const workspace = tempWorkspace();
        try {
            expect(readWorkspacePlugins(workspace)).toEqual([]);
            fs.mkdirSync(path.join(workspace, '.tsdi-agent'), { recursive: true });
            fs.writeFileSync(path.join(workspace, '.tsdi-agent', 'plugins.json'), '{not json');
            expect(readWorkspacePlugins(workspace)).toEqual([]);
            fs.writeFileSync(path.join(workspace, '.tsdi-agent', 'plugins.json'), JSON.stringify({
                plugins: [{ id: 'demo', entry: './plugins/demo.js', enabled: false }, { name: 'no id' }]
            }));
            expect(readWorkspacePlugins(workspace)).toEqual([{ id: 'demo', entry: './plugins/demo.js', enabled: false }]);
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }
}
