import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { RandomUuidGenerator } from '@tsdi/core';
import { AppRpcServer } from '../src/app-rpc/AppRpcServer';

function buildServer(runtime: any, options?: any) {
    return new AppRpcServer(
        runtime,
        new RandomUuidGenerator(),
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        { track: () => undefined } as any,
        {} as any,
        options
    );
}

function readSettings(root: string): any {
    return JSON.parse(fs.readFileSync(path.join(root, 'settings.json'), 'utf8'));
}

@Suite('mcp.server.* RPC')
export class McpServersRpcTest {
    @Test('mcp.server.list projects safe server views without secrets')
    async listServers() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-mcp-list-'));
        try {
            fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({
                model: { provider: 'deepseek' },
                mcp: {
                    servers: [
                        { id: 'remote', title: 'Remote', url: 'https://example.test/mcp', auth: { type: 'bearer', bearerToken: 'secret' }, allowedTools: ['echo'] },
                        { id: 'local', command: 'node', args: ['server.js'], headers: { 'X-Key': 'secret' }, cwd: '/tmp/work', timeoutMs: 15000, autoReconnect: false, reconnectMaxAttempts: 3, reconnectBackoffBaseMs: 100, reconnectBackoffMaxMs: 2000 }
                    ]
                }
            }, null, 2));
            const server = buildServer({}, { hooksRoot: root });
            const result = await (server as any).dispatch('mcp.server.list', {}, {});
            expect(result.root).toEqual(root);
            expect(result.servers).toEqual([
                {
                    id: 'remote',
                    title: 'Remote',
                    transport: 'http',
                    target: 'https://example.test/mcp',
                    url: 'https://example.test/mcp',
                    auth: 'bearer',
                    authenticated: false,
                    allowedTools: ['echo'],
                    hasStaticTools: false
                },
                {
                    id: 'local',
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
                }
            ]);
            expect(JSON.stringify(result)).not.toContain('secret');
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('mcp.server.save persists the server, preserves auth and reports live apply state')
    async savesServer() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-mcp-save-'));
        try {
            const applied: any[] = [];
            const runtime = {
                applyMcpServers: (servers: any[]) => {
                    applied.push(servers);
                    return { applied: true, added: ['demo'], removed: [], changed: [], staticToolsChanged: false, restartRequired: false };
                }
            };
            const server = buildServer(runtime, { hooksRoot: root });
            const saved = await (server as any).dispatch('mcp.server.save', {
                server: {
                    id: 'demo', url: 'https://example.test/mcp', bearerToken: 'token', allowedTools: ['echo'],
                    cwd: '/tmp/demo', timeoutMs: 12000, autoReconnect: false, reconnectMaxAttempts: 4,
                    reconnectBackoffBaseMs: 120, reconnectBackoffMaxMs: 1800
                }
            }, {});
            expect(saved.created).toEqual(true);
            expect(saved.live).toEqual(true);
            expect(saved.restartRequired).toEqual(false);
            expect(saved.server.id).toEqual('demo');
            expect(saved.server.auth).toEqual('bearer');
            expect(saved.server.cwd).toEqual('/tmp/demo');
            expect(saved.server.reconnectMaxAttempts).toEqual(4);
            expect(JSON.stringify(saved)).not.toContain('token');
            expect(readSettings(root).mcp.servers[0].auth).toEqual({ type: 'bearer', bearerToken: 'token' });
            expect(readSettings(root).mcp.servers[0].cwd).toEqual('/tmp/demo');
            expect(readSettings(root).mcp.servers[0].timeoutMs).toEqual(12000);
            expect(applied.length).toEqual(1);
            expect(applied[0][0].auth.bearerToken).toEqual('token');

            // Editing keeps the stored bearer token when the form omits it.
            const edited = await (server as any).dispatch('mcp.server.save', {
                server: { id: 'demo', url: 'https://example.test/mcp2' }
            }, {});
            expect(edited.created).toEqual(false);
            expect(readSettings(root).mcp.servers[0].url).toEqual('https://example.test/mcp2');
            expect(readSettings(root).mcp.servers[0].auth).toEqual({ type: 'bearer', bearerToken: 'token' });
            expect(applied.length).toEqual(2);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('mcp.server.save propagates stable validation codes')
    async saveErrors() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-mcp-errors-'));
        try {
            const server = buildServer({}, { hooksRoot: root });
            let message = '';
            try {
                await (server as any).dispatch('mcp.server.save', { server: { id: 'demo', url: 'ftp://example.test' } }, {});
            } catch (error: any) {
                message = error.message;
            }
            expect(message).toEqual('mcp-settings:invalidUrl');
            expect(fs.existsSync(path.join(root, 'settings.json'))).toEqual(false);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('mcp.server.remove deletes the server and reports restart needs for static tools')
    async removesServer() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-mcp-remove-'));
        try {
            fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({
                mcp: { servers: [{ id: 'demo', command: 'echo', tools: [{ name: 'echo' }] }] }
            }, null, 2));
            const applied: any[] = [];
            const server = buildServer({
                applyMcpServers: (servers: any[]) => {
                    applied.push(servers);
                    return { applied: true, added: [], removed: ['demo'], changed: [], staticToolsChanged: true, restartRequired: true };
                }
            }, { hooksRoot: root });
            const removed = await (server as any).dispatch('mcp.server.remove', { id: 'demo' }, {});
            expect(removed.removed).toEqual(true);
            expect(removed.restartRequired).toEqual(true);
            expect(removed.servers).toEqual([]);
            expect(readSettings(root).mcp.servers).toEqual([]);
            expect(applied[0]).toEqual([]);

            const missing = await (server as any).dispatch('mcp.server.remove', { id: 'demo' }, {});
            expect(missing.removed).toEqual(false);
            expect(missing.restartRequired).toEqual(false);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('mcp.server.reconnect forwards the server id and rejects unknown servers')
    async reconnectsServer() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-mcp-reconnect-'));
        try {
            fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({
                mcp: { servers: [{ id: 'demo', command: 'echo' }] }
            }, null, 2));
            const calls: Array<string | undefined> = [];
            const server = buildServer({
                reconnectMcpServer: (id?: string) => {
                    calls.push(id);
                    return id ? 1 : 3;
                }
            }, { hooksRoot: root });
            expect(await (server as any).dispatch('mcp.server.reconnect', { id: 'demo' }, {}))
                .toEqual({ id: 'demo', reconnected: 1 });
            expect(await (server as any).dispatch('mcp.server.reconnect', {}, {}))
                .toEqual({ id: undefined, reconnected: 3 });
            expect(calls).toEqual(['demo', undefined]);

            let message = '';
            try {
                await (server as any).dispatch('mcp.server.reconnect', { id: 'ghost' }, {});
            } catch (error: any) {
                message = error.message;
            }
            expect(message).toEqual('mcp-settings:notFound');

            const noRuntime = buildServer({}, { hooksRoot: root });
            let noRuntimeMessage = '';
            try {
                await (noRuntime as any).dispatch('mcp.server.reconnect', { id: 'demo' }, {});
            } catch (error: any) {
                noRuntimeMessage = error.message;
            }
            expect(noRuntimeMessage).toContain('MCP server runtime is not available');
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('capabilities advertise the mcp.server methods')
    async capabilities() {
        const server = buildServer({});
        const capabilities = await (server as any).dispatch('app.capabilities', {}, {});
        for (const method of ['mcp.server.list', 'mcp.server.save', 'mcp.server.remove', 'mcp.server.reconnect']) {
            expect(capabilities.methods).toContain(method);
            expect(capabilities.contractSchemas.methods[method]).toBeTruthy();
        }
    }
}
