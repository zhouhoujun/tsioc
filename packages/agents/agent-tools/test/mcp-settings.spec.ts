import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    AgentMcpSettingsError,
    LocalMcpClientRegistry,
    McpClient,
    listAgentMcpServers,
    normalizeAgentMcpServer,
    readAgentMcpServers,
    removeAgentMcpServer,
    saveAgentMcpServer
} from '../mcp';

function tempRoot(prefix: string): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function readJson(root: string, name = 'settings.json'): any {
    return JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
}

class ReconMcpClient implements McpClient {
    listCalls = 0;
    closeCalls = 0;
    async listTools() {
        this.listCalls++;
        return [{ name: 'echo', description: 'Echo' }];
    }
    async callTool(name: string, args?: Record<string, any>) {
        return { content: [{ type: 'text', text: `${name}:${args?.value ?? ''}` }] };
    }
    close() {
        this.closeCalls++;
    }
}

@Suite('MCP server settings management')
export class McpSettingsTest {
    @Test('saves, projects and removes servers while preserving unrelated settings')
    savesAndRemoves() {
        const root = tempRoot('mcp-settings-');
        try {
            fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({
                model: { provider: 'deepseek' },
                mcp: { protocolVersion: 'keep-me', servers: [] }
            }, null, 2));
            const saved = saveAgentMcpServer(root, {
                id: 'remote',
                title: 'Remote',
                url: ' https://example.test/mcp ',
                bearerToken: 'secret-token',
                headers: { Authorization: 'Bearer x' },
                allowedTools: ['echo', 'echo', 'sum']
            });
            expect(saved.created).toEqual(true);
            expect(saved.server).toEqual({
                id: 'remote',
                title: 'Remote',
                transport: 'http',
                target: 'https://example.test/mcp',
                url: 'https://example.test/mcp',
                auth: 'bearer',
                authenticated: false,
                allowedTools: ['echo', 'sum'],
                hasStaticTools: false
            });
            // Secrets stay on disk and never reach the safe view.
            expect(JSON.stringify(saved.server)).not.toContain('secret-token');
            const stored = readJson(root);
            expect(stored.model).toEqual({ provider: 'deepseek' });
            expect(stored.mcp.protocolVersion).toEqual('keep-me');
            expect(stored.mcp.servers[0].bearerToken).toBeUndefined();
            expect(stored.mcp.servers[0].auth).toEqual({ type: 'bearer', bearerToken: 'secret-token' });
            expect(stored.mcp.servers[0].headers).toEqual({ Authorization: 'Bearer x' });

            saveAgentMcpServer(root, { id: 'stdio', command: 'node "a b.js" --flag', allowedTools: undefined });
            expect(readJson(root).mcp.servers[1]).toEqual({
                id: 'stdio',
                command: 'node',
                args: ['a b.js', '--flag']
            });
            expect(readAgentMcpServers(root).length).toEqual(2);

            // Editing keeps secrets unless auth fields are supplied.
            const edited = saveAgentMcpServer(root, {
                id: 'remote',
                title: '',
                url: 'https://example.test/mcp2',
                command: null
            }, { preserveAuth: true });
            expect(edited.created).toEqual(false);
            expect(edited.server.auth).toEqual('bearer');
            expect(edited.server.title).toBeUndefined();
            expect(edited.server.allowedTools).toEqual(['echo', 'sum']);
            expect(readJson(root).mcp.servers[0].auth).toEqual({ type: 'bearer', bearerToken: 'secret-token' });

            const removed = removeAgentMcpServer(root, 'remote');
            expect(removed.removed).toEqual(true);
            expect(removed.servers.map(server => server.id)).toEqual(['stdio']);
            expect(listAgentMcpServers(root).map(server => server.id)).toEqual(['stdio']);
            expect(removeAgentMcpServer(root, 'missing').removed).toEqual(false);
            expect(readJson(root).model).toEqual({ provider: 'deepseek' });
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('rejects invalid drafts with stable error codes and leaves settings untouched')
    validatesDrafts() {
        const root = tempRoot('mcp-validate-');
        try {
            const before = JSON.stringify({ mcp: { servers: [{ id: 'keep', command: 'echo' }] } });
            fs.writeFileSync(path.join(root, 'settings.json'), before);
            const codes: string[] = [];
            for (const draft of [
                { id: 'bad id', url: 'https://example.test' },
                { id: 'demo' },
                { id: 'demo', url: 'https://example.test', command: 'node server.js' },
                { id: 'demo', url: 'ftp://example.test' },
                { id: 'demo', url: 'https://example.test', timeoutMs: -5 }
            ]) {
                try {
                    normalizeAgentMcpServer(draft as any);
                    codes.push('ok');
                } catch (error) {
                    codes.push((error as AgentMcpSettingsError).code);
                }
            }
            expect(codes).toEqual(['invalidId', 'transportRequired', 'transportConflict', 'invalidUrl', 'invalidTimeout']);
            expect(() => saveAgentMcpServer(root, { id: 'bad id', command: 'x' })).toThrow('mcp-settings:invalidId');
            expect(JSON.stringify(readJson(root))).toEqual(before);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('persists cwd, timeout and reconnect policy while rejecting invalid values')
    advancedOptions() {
        const root = tempRoot('mcp-advanced-');
        try {
            const saved = saveAgentMcpServer(root, {
                id: 'demo',
                command: 'node server.js',
                cwd: '/tmp/work',
                timeoutMs: 15000,
                autoReconnect: false,
                reconnectMaxAttempts: 3,
                reconnectBackoffBaseMs: 100,
                reconnectBackoffMaxMs: 2000
            });
            expect(saved.server).toEqual({
                id: 'demo',
                transport: 'stdio',
                target: 'node server.js',
                command: 'node server.js',
                auth: 'none',
                authenticated: false,
                allowedTools: [],
                hasStaticTools: false,
                cwd: '/tmp/work',
                timeoutMs: 15000,
                autoReconnect: false,
                reconnectMaxAttempts: 3,
                reconnectBackoffBaseMs: 100,
                reconnectBackoffMaxMs: 2000
            });
            expect(readJson(root).mcp.servers[0]).toEqual({
                id: 'demo',
                command: 'node',
                args: ['server.js'],
                cwd: '/tmp/work',
                timeoutMs: 15000,
                autoReconnect: false,
                reconnectMaxAttempts: 3,
                reconnectBackoffBaseMs: 100,
                reconnectBackoffMaxMs: 2000
            });

            const cleared = saveAgentMcpServer(root, {
                id: 'demo',
                command: 'node server.js',
                cwd: null,
                timeoutMs: null,
                autoReconnect: null,
                reconnectMaxAttempts: null,
                reconnectBackoffBaseMs: null,
                reconnectBackoffMaxMs: null
            });
            expect(cleared.server.cwd).toBeUndefined();
            expect(cleared.server.timeoutMs).toBeUndefined();
            expect(cleared.server.autoReconnect).toBeUndefined();
            expect(readJson(root).mcp.servers[0]).toEqual({ id: 'demo', command: 'node', args: ['server.js'] });

            const codes: string[] = [];
            for (const draft of [
                { id: 'bad', command: 'node x.js', reconnectMaxAttempts: 0 },
                { id: 'bad', command: 'node x.js', reconnectBackoffBaseMs: -1 },
                { id: 'bad', command: 'node x.js', reconnectBackoffMaxMs: 1.5 }
            ]) {
                try {
                    saveAgentMcpServer(root, draft as any);
                    codes.push('ok');
                } catch (error) {
                    codes.push((error as AgentMcpSettingsError).code);
                }
            }
            expect(codes).toEqual(['invalidRetry', 'invalidBackoff', 'invalidBackoff']);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('preserveAuth:false clears auth like the CLI re-add contract')
    clearsAuthForCli() {
        const root = tempRoot('mcp-cli-auth-');
        try {
            saveAgentMcpServer(root, { id: 'demo', url: 'https://example.test/mcp', bearerToken: 'token' });
            expect(readJson(root).mcp.servers[0].auth).toEqual({ type: 'bearer', bearerToken: 'token' });
            saveAgentMcpServer(root, { id: 'demo', url: 'https://example.test/mcp' }, { preserveAuth: false });
            expect(readJson(root).mcp.servers[0].auth).toBeUndefined();
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }
}

@Suite('LocalMcpClientRegistry live control')
export class LocalMcpClientRegistryControlTest {
    @Test('reconnect drops the cached client/tool list for one or all servers')
    async reconnects() {
        const first = new ReconMcpClient();
        const second = new ReconMcpClient();
        const registry = new LocalMcpClientRegistry({
            servers: [
                { id: 'a', command: 'echo', client: first },
                { id: 'b', command: 'echo', client: second }
            ]
        });
        await registry.listServerTools('a');
        await registry.listServerTools('a');
        await registry.listServerTools('b');
        expect(first.listCalls).toEqual(1);
        expect(second.listCalls).toEqual(1);
        expect(registry.reconnect('a')).toEqual(1);
        expect(first.closeCalls).toEqual(1);
        expect(second.closeCalls).toEqual(0);
        await registry.listServerTools('a');
        expect(first.listCalls).toEqual(2);
        expect(registry.reconnect()).toEqual(2);
        expect(second.closeCalls).toEqual(1);
        expect(() => registry.reconnect('missing')).toThrow("MCP server 'missing' is not configured.");
    }

    @Test('replaceServers reports added/removed/changed and static manifest changes')
    async replaceServers() {
        const first = new ReconMcpClient();
        const registry = new LocalMcpClientRegistry({
            servers: [{ id: 'a', command: 'echo', client: first }]
        });
        await registry.listServerTools('a');
        expect(registry.replaceServers([
            { id: 'a', command: 'echo', client: first },
            { id: 'b', command: 'echo' }
        ])).toEqual({ added: ['b'], removed: [], changed: [], staticToolsChanged: false });

        // Changing a server closes its live client and reports the change.
        expect(registry.replaceServers([
            { id: 'a', command: 'echo --changed', client: first },
            { id: 'b', command: 'echo' }
        ])).toEqual({ added: [], removed: [], changed: ['a'], staticToolsChanged: false });
        expect(first.closeCalls).toEqual(1);

        // Adding a server with a static tools manifest changes startup tools.
        expect(registry.replaceServers([
            { id: 'a', command: 'echo --changed', client: first },
            { id: 'b', command: 'echo', tools: [{ name: 'echo' }] }
        ])).toEqual({ added: [], removed: [], changed: ['b'], staticToolsChanged: true });

        // Removing that manifest server reports the static change again.
        expect(registry.replaceServers([
            { id: 'a', command: 'echo --changed', client: first }
        ])).toEqual({ added: [], removed: ['b'], changed: [], staticToolsChanged: true });
        expect(registry.getServers().map(server => server.id)).toEqual(['a']);
    }
}
