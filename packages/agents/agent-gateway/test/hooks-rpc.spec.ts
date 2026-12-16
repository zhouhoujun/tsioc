import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { RandomUuidGenerator } from '@tsdi/core';
import { AGENT_HOOKS_FILE, AGENT_HOOKS_TRUST_FILE, hashAgentHook } from '@tsdi/agent';
import { AppRpcServer } from '../src/app-rpc/AppRpcServer';
import { AGENT_APP_RPC_METHODS, createAgentAppRpcClient, type AgentAppRpcMethod } from '../src/app-rpc/capabilities';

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

@Suite('hooks.list RPC for attach/web clients')
export class HooksRpcTest {
    @Test('returns the gateway runtime hook summary')
    async listsHooks() {
        const summary = [{ stage: 'beforeTurn', commands: ['npm test'], functions: [] }];
        const server = buildServer({ getHookSummary: () => summary });
        await expect((server as any).dispatch('hooks.list', {}, {})).resolves.toEqual(summary);
    }

    @Test('returns an empty list when the runtime exposes no summary')
    async emptySummary() {
        const server = buildServer({});
        await expect((server as any).dispatch('hooks.list', {}, {})).resolves.toEqual([]);
    }

    @Test('hooks.trust.list reports the trust state of declared hooks')
    async trustState() {
        const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-hooks-trust-'));
        try {
            fs.writeFileSync(path.join(workspace, AGENT_HOOKS_FILE), JSON.stringify({
                beforeTurn: [{ command: 'npm test' }, { command: 'npm run lint' }]
            }));
            fs.writeFileSync(path.join(workspace, AGENT_HOOKS_TRUST_FILE), JSON.stringify({
                version: 1,
                hooks: {
                    [hashAgentHook('beforeTurn', { command: 'npm test' })]: { stage: 'beforeTurn', trustedAt: 7 }
                }
            }));
            const server = buildServer({}, { workspace });
            const entries = await (server as any).dispatch('hooks.trust.list', {}, {});
            expect(entries).toEqual([
                { stage: 'beforeTurn', name: 'npm test', trusted: true, trustedAt: 7 },
                { stage: 'beforeTurn', name: 'npm run lint', trusted: false }
            ]);
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('hooks.trust.write grants trust at the CLI root and reloads the runtime hooks')
    async writeTrust() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-hooks-write-'));
        const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-hooks-workspace-'));
        try {
            fs.writeFileSync(path.join(root, AGENT_HOOKS_FILE), JSON.stringify({
                beforeTurn: [{ name: 'notify', command: 'npm test' }]
            }));
            const reloaded: any[] = [];
            const options: any = { workspace, hooksRoot: root };
            const server = buildServer({ reloadHooks: (hooks: any) => reloaded.push(hooks) }, options);
            const result = await (server as any).dispatch('hooks.trust.write', {}, {});
            expect(result.count).toEqual(1);
            expect(result.path).toEqual(path.join(root, AGENT_HOOKS_TRUST_FILE));
            expect(fs.existsSync(path.join(root, AGENT_HOOKS_TRUST_FILE))).toEqual(true);
            expect(result.hooks.length).toEqual(1);
            expect(result.hooks[0].stage).toEqual('beforeTurn');
            expect(result.hooks[0].name).toEqual('notify');
            expect(result.hooks[0].trusted).toEqual(true);
            expect(typeof result.hooks[0].trustedAt).toEqual('number');
            // The running runtime gets the annotated hooks immediately.
            expect(reloaded.length).toEqual(1);
            expect(reloaded[0].requireTrust).toEqual(true);
            expect(reloaded[0].beforeTurn[0].trusted).toEqual(true);
            expect(options.hooks).toBe(reloaded[0]);
            // Both RPCs resolve the CLI root, not the workspace copy.
            const listed = await (server as any).dispatch('hooks.trust.list', {}, {});
            expect(listed).toEqual(result.hooks);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('hooks.trust.write with untrust clears trust but keeps hooks gated')
    async revokeTrust() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-hooks-untrust-'));
        try {
            fs.writeFileSync(path.join(root, AGENT_HOOKS_FILE), JSON.stringify({
                beforeTurn: [{ name: 'notify', command: 'npm test' }]
            }));
            const reloaded: any[] = [];
            const options: any = { hooksRoot: root };
            const server = buildServer({ reloadHooks: (hooks: any) => reloaded.push(hooks) }, options);
            const granted = await (server as any).dispatch('hooks.trust.write', {}, {});
            expect(granted.hooks[0].trusted).toEqual(true);
            const result = await (server as any).dispatch('hooks.trust.write', { untrust: true }, {});
            expect(result.count).toEqual(0);
            expect(result.path).toEqual(path.join(root, AGENT_HOOKS_TRUST_FILE));
            expect(result.hooks[0].trusted).toEqual(false);
            expect(fs.existsSync(path.join(root, AGENT_HOOKS_TRUST_FILE))).toEqual(true);
            expect(reloaded.length).toEqual(2);
            expect(reloaded[1].requireTrust).toEqual(true);
            expect(reloaded[1].beforeTurn[0].trusted).toEqual(false);
            expect(options.hooks).toBe(reloaded[1]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('hooks.trust.write falls back to the workspace root when no CLI root is set')
    async writeTrustWorkspaceFallback() {
        const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-hooks-fallback-'));
        try {
            fs.writeFileSync(path.join(workspace, AGENT_HOOKS_FILE), JSON.stringify({
                beforeTurn: { name: 'ws-hook', command: 'echo ok' }
            }));
            const server = buildServer({}, { workspace });
            const result = await (server as any).dispatch('hooks.trust.write', {}, {});
            expect(result.count).toEqual(1);
            expect(result.hooks[0].trusted).toEqual(true);
            expect(fs.existsSync(path.join(workspace, AGENT_HOOKS_TRUST_FILE))).toEqual(true);
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('hooks.declaration.list projects stage/index positions and trust')
    async listDeclarations() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-hooks-decl-'));
        try {
            const firstHook = { command: 'npm test', args: ['--watch'], cwd: '/tmp/work', env: { SECRET: 'hidden' } };
            fs.writeFileSync(path.join(root, AGENT_HOOKS_FILE), JSON.stringify({
                beforeTurn: [firstHook, { name: 'lint', command: 'npm run lint' }]
            }));
            fs.writeFileSync(path.join(root, AGENT_HOOKS_TRUST_FILE), JSON.stringify({
                version: 1,
                hooks: {
                    [hashAgentHook('beforeTurn', firstHook)]: { stage: 'beforeTurn', trustedAt: 7 }
                }
            }));
            const server = buildServer({}, { hooksRoot: root });
            const listed = await (server as any).dispatch('hooks.declaration.list', {}, {});
            expect(listed.hooks).toEqual([
                { stage: 'beforeTurn', index: 0, type: 'command', command: 'npm test', args: ['--watch'], cwd: '/tmp/work', trusted: true, trustedAt: 7 },
                { stage: 'beforeTurn', index: 1, type: 'command', name: 'lint', command: 'npm run lint', trusted: false }
            ]);
            expect(JSON.stringify(listed)).not.toContain('hidden');
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('hooks.declaration.save adds then edits a hook and reloads annotated hooks')
    async saveDeclarations() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-hooks-save-'));
        try {
            const reloaded: any[] = [];
            const options: any = { hooksRoot: root };
            const server = buildServer({ reloadHooks: (hooks: any) => reloaded.push(hooks) }, options);

            const added = await (server as any).dispatch('hooks.declaration.save', {
                stage: 'beforeTurn',
                patch: { command: ' npm test ', name: 'tests' }
            }, {});
            expect(added.hooks).toEqual([
                { stage: 'beforeTurn', index: 0, type: 'command', name: 'tests', command: 'npm test', trusted: false }
            ]);
            expect(added.path).toEqual(path.join(root, AGENT_HOOKS_FILE));
            expect(reloaded.length).toEqual(1);
            expect(reloaded[0].beforeTurn).toBeDefined();

            await (server as any).dispatch('hooks.trust.write', {}, {});
            expect(reloaded.length).toEqual(2);
            expect(reloaded[1].beforeTurn[0].trusted).toEqual(true);

            // Editing the declaration changes its hash, so its grant is dropped
            // while the runtime keeps the annotated (gated) hook list.
            const edited = await (server as any).dispatch('hooks.declaration.save', {
                stage: 'beforeTurn',
                index: 0,
                patch: { command: 'npm test -- --changed' }
            }, {});
            expect(edited.hooks.map((entry: any) => entry.trusted)).toEqual([false]);
            expect(edited.hooks[0].name).toEqual('tests');
            expect(reloaded.length).toEqual(3);
            expect(reloaded[2].requireTrust).toEqual(true);
            expect(reloaded[2].beforeTurn[0].trusted).toEqual(false);
            expect(reloaded[2].beforeTurn[0].command).toEqual('npm test -- --changed');
            expect(options.hooks).toBe(reloaded[2]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('hooks.declaration.remove drops the declaration and its stale grant')
    async removeDeclarations() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-hooks-remove-'));
        try {
            const reloaded: any[] = [];
            const server = buildServer({ reloadHooks: (hooks: any) => reloaded.push(hooks) }, { hooksRoot: root });
            await (server as any).dispatch('hooks.declaration.save', {
                stage: 'afterTool',
                patch: { command: 'echo done' }
            }, {});
            await (server as any).dispatch('hooks.trust.write', {}, {});
            const before = JSON.parse(fs.readFileSync(path.join(root, AGENT_HOOKS_TRUST_FILE), 'utf8'));
            expect(Object.keys(before.hooks).length).toEqual(1);

            const removed = await (server as any).dispatch('hooks.declaration.remove', { stage: 'afterTool', index: 0 }, {});
            expect(removed.hooks).toEqual([]);
            expect(JSON.parse(fs.readFileSync(path.join(root, AGENT_HOOKS_FILE), 'utf8')).afterTool).toEqual(undefined);
            const after = JSON.parse(fs.readFileSync(path.join(root, AGENT_HOOKS_TRUST_FILE), 'utf8'));
            expect(Object.keys(after.hooks).length).toEqual(0);
            expect(reloaded[reloaded.length - 1].afterTool).toEqual(undefined);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('hooks.declaration.save reports stable validation codes')
    async declarationErrors() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-hooks-errors-'));
        try {
            const server = buildServer({}, { hooksRoot: root });
            const cases: Array<[any, string]> = [
                [{ stage: 'nope', patch: { command: 'x' } }, 'invalidStage'],
                [{ stage: 'beforeTurn', patch: { command: 'x', type: 'http' } }, 'urlRequired'],
                [{ stage: 'beforeTurn', index: 4, patch: { command: 'x' } }, 'notFound']
            ];
            const codes: string[] = [];
            for (const [params, code] of cases) {
                try {
                    await (server as any).dispatch('hooks.declaration.save', params, {});
                    codes.push('ok');
                } catch (error: any) {
                    codes.push(error.message);
                }
            }
            expect(codes).toEqual(cases.map(([, code]) => `hooks-declaration:${code}`));

            // A failed write must not leave a declaration behind.
            const listed = await (server as any).dispatch('hooks.declaration.list', {}, {});
            expect(listed.hooks).toEqual([]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }

    @Test('capabilities advertise the hooks methods')
    async capabilities() {
        const server = buildServer({});
        const capabilities = await (server as any).dispatch('app.capabilities', {}, {});
        expect(capabilities.methods).toContain('hooks.list');
        expect(capabilities.methods).toContain('hooks.trust.list');
        expect(capabilities.methods).toContain('hooks.trust.write');
        expect(capabilities.methods).toContain('hooks.declaration.list');
        expect(capabilities.methods).toContain('hooks.declaration.save');
        expect(capabilities.methods).toContain('hooks.declaration.remove');
        expect(capabilities.protocolVersion).toEqual(1);
        expect(capabilities.features.sse).toEqual(true);
        expect(capabilities.descriptors.length).toEqual(capabilities.methods.length);
        expect(capabilities.descriptors.find((entry: any) => entry.id === 'hooks.list')).toEqual({
            id: 'hooks.list', kind: 'rpc'
        });
    }

    @Test('exposes a literal method union for typed clients')
    async typedMethodUnion() {
        const method: AgentAppRpcMethod = 'session.sandbox_mode.set';
        expect(AGENT_APP_RPC_METHODS).toContain(method);
        expect(AGENT_APP_RPC_METHODS).toContain('session.side_question');
        expect(AGENT_APP_RPC_METHODS).toContain('session.undo_turn');
        expect(AGENT_APP_RPC_METHODS.length).toBeGreaterThan(160);
        expect(new Set(AGENT_APP_RPC_METHODS).size).toEqual(AGENT_APP_RPC_METHODS.length);
    }

    @Test('typed client forwards only known methods')
    async typedClient() {
        const calls: Array<{ method: string; params: any }> = [];
        const client = createAgentAppRpcClient({
            request: async (method, params) => { calls.push({ method, params }); return { ok: true }; }
        });
        const response = await client.request('session.list', {});
        expect(response).toEqual({ ok: true });
        expect(calls[0]).toEqual({ method: 'session.list', params: {} });
        expect(client.has('hooks.trust.list')).toEqual(true);
        expect(client.has('does.not.exist')).toEqual(false);
        expect(client.methods.length).toEqual(AGENT_APP_RPC_METHODS.length);
    }
}
