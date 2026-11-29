import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { runAgentPluginAdd, runAgentPluginCheck, runAgentPluginList, runAgentPluginRemove, runAgentPluginSetEnabled } from '../src/plugin-command';

async function workspaceWith(plugins?: any[]): Promise<string> {
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-plugin-'));
    if (plugins) {
        fs.mkdirSync(path.join(workspace, '.tsdi-agent'), { recursive: true });
        fs.writeFileSync(path.join(workspace, '.tsdi-agent', 'plugins.json'), JSON.stringify({ plugins }));
    }
    return workspace;
}

function readPlugins(workspace: string): any[] {
    const parsed = JSON.parse(fs.readFileSync(path.join(workspace, '.tsdi-agent', 'plugins.json'), 'utf8'));
    return parsed.plugins;
}

async function capture(run: () => Promise<void>): Promise<string> {
    const original = process.stdout.write;
    let output = '';
    (process.stdout as any).write = (chunk: any) => { output += String(chunk); return true; };
    try {
        await run();
    } finally {
        (process.stdout as any).write = original;
    }
    return output;
}

@Suite('plugin CLI')
export class PluginCommandTest {
    @Test('lists configured plugins with enabled state')
    async list() {
        const workspace = await workspaceWith([
            { id: 'reviewer', name: 'Reviewer', version: '1.2.0', enabled: true },
            { id: 'quiet', enabled: false }
        ]);
        try {
            const output = await capture(() => runAgentPluginList({ workspace }));
            expect(output).toContain('enabled   reviewer 1.2.0  Reviewer');
            expect(output).toContain('disabled  quiet');
            const json = await capture(() => runAgentPluginList({ workspace, json: true }));
            expect(JSON.parse(json).plugins.map((plugin: any) => plugin.id)).toEqual(['quiet', 'reviewer']);
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('enable/disable rewrites the manifest and preserves other plugins')
    async toggle() {
        const workspace = await workspaceWith([
            { id: 'one', enabled: true },
            { id: 'two', enabled: true }
        ]);
        try {
            await runAgentPluginSetEnabled('two', false, { workspace });
            expect(readPlugins(workspace)).toEqual([
                { id: 'one', enabled: true },
                { id: 'two', enabled: false }
            ]);
            await runAgentPluginSetEnabled('two', true, { workspace });
            expect(readPlugins(workspace)[1]).toEqual({ id: 'two', enabled: true });
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('rejects unknown ids and malformed files')
    async failures() {
        const workspace = await workspaceWith([{ id: 'one' }]);
        try {
            await expect(runAgentPluginSetEnabled('missing', true, { workspace })).rejects.toThrow('not found');
            fs.writeFileSync(path.join(workspace, '.tsdi-agent', 'plugins.json'), '{not json');
            await expect(runAgentPluginList({ workspace })).rejects.toThrow('Invalid plugin file');
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('add and remove rewrite the manifest sorted by id')
    async addRemove() {
        const workspace = await workspaceWith();
        try {
            await runAgentPluginAdd('zeta', { workspace, name: 'Zeta', version: '0.1.0' });
            await runAgentPluginAdd('alpha', { workspace });
            expect(readPlugins(workspace)).toEqual([
                { id: 'alpha', enabled: true },
                { id: 'zeta', name: 'Zeta', version: '0.1.0', enabled: true }
            ]);
            await expect(runAgentPluginAdd('alpha', { workspace })).rejects.toThrow('already exists');
            await runAgentPluginRemove('zeta', { workspace });
            expect(readPlugins(workspace)).toEqual([{ id: 'alpha', enabled: true }]);
            await expect(runAgentPluginRemove('zeta', { workspace })).rejects.toThrow('not found');
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('add persists a plugin entry module')
    async addEntry() {
        const workspace = await workspaceWith();
        try {
            await runAgentPluginAdd('demo', { workspace, entry: './plugins/demo.js' });
            expect(readPlugins(workspace)).toEqual([{ id: 'demo', enabled: true, entry: './plugins/demo.js' }]);
            const output = await capture(() => runAgentPluginList({ workspace }));
            expect(output).toContain('./plugins/demo.js');
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('check reports loaded tools, failures and disabled entries')
    async check() {
        const workspace = await workspaceWith([
            { id: 'ok', entry: './plugins/ok.js' },
            { id: 'bad', entry: './plugins/missing.js' },
            { id: 'off', entry: './plugins/ok.js', enabled: false }
        ]);
        try {
            fs.mkdirSync(path.join(workspace, 'plugins'), { recursive: true });
            fs.writeFileSync(path.join(workspace, 'plugins', 'ok.js'), "module.exports = { tools: [{ name: 'hello', description: 'hi', invoke: async () => 'hi' }] };");
            let failures = -1;
            const output = await capture(async () => { failures = await runAgentPluginCheck({ workspace }); });
            expect(failures).toEqual(1);
            expect(output).toContain('ok       ok  1 tools');
            expect(output).toContain('error    bad');
            expect(output).toContain('disabled off');
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('an empty workspace lists no plugins')
    async empty() {
        const workspace = await workspaceWith();
        try {
            const output = await capture(() => runAgentPluginList({ workspace }));
            expect(output).toContain('No plugins configured');
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }
}
