import expect = require('expect');
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Suite, Test } from '@tsdi/unit';
import { addHostWorkspaceRoot, collectWorkspaceRoots, matchWorkspaceRoot, readWorkspaceRootsFile, removeHostWorkspaceRoot, writeWorkspaceRootsFile } from '../src/app-rpc/workspace-roots';
import { createSession } from '../src/app-rpc/bootstrap-rpc';
import { applySessionWorkspace } from '../src/app-rpc/workspace-session';
import { CORE_EXTRA_CONTRACTS, CORE_EXTRA_CONTRACT_METHOD_IDS } from '../src/app-rpc/rpc-core-contracts';

@Suite('workspace roots')
export class WorkspaceRootsTest {
    @Test('normalizes the default and additional roots')
    roots() {
        const root = path.join(os.tmpdir(), 'tsdi-root');
        const extra = path.join(os.tmpdir(), 'tsdi-extra');
        expect(collectWorkspaceRoots(root, [extra, root, ''])).toEqual([path.resolve(root), path.resolve(extra)]);
    }

    @Test('matches roots and subdirectories without sibling-prefix false positives')
    matches() {
        const root = path.resolve(path.join(os.tmpdir(), 'tsdi-root'));
        const sibling = path.resolve(path.join(os.tmpdir(), 'tsdi-root-other'));
        expect(matchWorkspaceRoot(root, [root])).toEqual(root);
        expect(matchWorkspaceRoot(path.join(root, 'sub'), [root])).toEqual(root);
        expect(matchWorkspaceRoot(sibling, [root])).toBeUndefined();
        expect(matchWorkspaceRoot('', [root])).toBeUndefined();
    }

    @Test('applies allowed session workspaces and rejects unknown roots')
    async applies() {
        const root = path.join(os.tmpdir(), 'tsdi-default-root');
        const extra = path.join(os.tmpdir(), 'tsdi-extra-root');
        const writes: Array<[string, string]> = [];
        const host: any = {
            resolveWorkspace: () => root,
            options: { workspaceRoots: [extra] },
            sessions: {
                get: async () => ({}),
                setWorkspace: async (sessionId: string, workspace: string) => { writes.push([sessionId, workspace]); }
            }
        };
        await applySessionWorkspace(host, 's1', extra);
        await applySessionWorkspace(host, 's2');
        await applySessionWorkspace(host, 's4', path.join(extra, 'worktrees', 'feature'));
        await expect(applySessionWorkspace(host, 's3', '/not/allowed')).rejects.toThrow();
        expect(writes).toEqual([
            ['s1', path.resolve(extra)],
            ['s2', path.resolve(root)],
            ['s4', path.resolve(extra, 'worktrees', 'feature')]
        ]);
    }

    @Test('session.set_workspace authorizes, persists and returns the new workspace')
    async setWorkspaceContract() {
        expect(CORE_EXTRA_CONTRACT_METHOD_IDS).toContain('session.set_workspace');
        const calls: string[] = [];
        const host: any = {
            ensureSessionAccess: async (sessionId: string) => { calls.push(`access:${sessionId}`); },
            setSessionWorkspace: async (sessionId: string, workspace: string) => {
                calls.push(`set:${sessionId}:${workspace}`);
            },
            sessions: { get: async () => ({ workspace: '/tmp/ws-next' }) }
        };
        const contract = CORE_EXTRA_CONTRACTS.find(item => item.method === 'session.set_workspace')!;
        const result = await contract.handler({
            params: { sessionId: 's1', workspace: '/tmp/ws-next' },
            context: {} as any,
            host
        } as any);
        expect(result).toEqual({ updated: true, sessionId: 's1', workspace: '/tmp/ws-next' });
        expect(calls).toEqual(['access:s1', 'set:s1:/tmp/ws-next']);
        await expect(contract.handler({
            params: { sessionId: 's1', workspace: 'relative/path' },
            context: {} as any,
            host
        } as any)).rejects.toThrow(/absolute/);
    }

    @Test('keeps an allowed existing workspace on a plain turn')
    async keepsExisting() {
        const root = path.join(os.tmpdir(), 'tsdi-default-root');
        const extra = path.join(os.tmpdir(), 'tsdi-extra-root');
        const writes: Array<[string, string]> = [];
        const host: any = {
            resolveWorkspace: () => root,
            options: { workspaceRoots: [extra] },
            sessions: {
                get: async () => ({ workspace: path.join(extra, 'sub') }),
                setWorkspace: async (sessionId: string, workspace: string) => { writes.push([sessionId, workspace]); }
            }
        };
        await applySessionWorkspace(host, 's1');
        expect(writes).toEqual([]);
    }

    @Test('session.create forwards the requested workspace to the access/workspace guard')
    async creates() {
        const calls: Array<[string, string | undefined]> = [];
        const host: any = {
            uuid: { generate: () => 'uuid-1' },
            ensureSessionAccess: async () => undefined,
            sessionHandler: { track: () => undefined },
            setSessionWorkspace: async (sessionId: string, workspace?: string) => { calls.push([sessionId, workspace]); },
            sessions: { get: async () => ({ workspace: '/tmp/ws', createdAt: 1, updatedAt: 2 }) },
            resolveWorkspace: () => '/tmp/ws',
            resolveHistoryPrincipalId: () => 'local',
            options: {}
        };
        const result = await createSession(host, { workspace: '/tmp/project' }, {});
        expect(result.sessionId).toEqual('chatuuid1');
        expect(calls).toEqual([['chatuuid1', '/tmp/project']]);
    }

    @Test('adds and removes runtime roots while protecting the default workspace')
    async addsAndRemoves() {
        const base = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-roots-'));
        const root = path.join(base, 'default');
        const extra = path.join(base, 'extra');
        const other = path.join(base, 'other');
        await fs.mkdir(root);
        await fs.mkdir(extra);
        await fs.mkdir(other);
        try {
            const saved: string[][] = [];
            const host: any = {
                resolveWorkspace: () => root,
                options: {},
                saveWorkspaceRoots: (roots: string[]) => saved.push([...roots])
            };
            expect(await addHostWorkspaceRoot(host, extra)).toEqual([path.resolve(root), path.resolve(extra)]);
            expect(await addHostWorkspaceRoot(host, extra)).toEqual([path.resolve(root), path.resolve(extra)]);
            expect(saved).toEqual([[path.resolve(extra)]]);
            await addHostWorkspaceRoot(host, other);
            expect(await removeHostWorkspaceRoot(host, extra)).toEqual([path.resolve(root), path.resolve(other)]);
            expect(saved[saved.length - 1]).toEqual([path.resolve(other)]);
            await expect(removeHostWorkspaceRoot(host, root)).rejects.toThrow(/default workspace/);
            await expect(addHostWorkspaceRoot(host, 'relative/path')).rejects.toThrow(/absolute/);
            await expect(addHostWorkspaceRoot(host, path.join(base, 'missing'))).rejects.toThrow(/does not exist/);
        } finally {
            await fs.rm(base, { recursive: true, force: true });
        }
    }

    @Test('registers add/remove root contracts that route to the host')
    async rootContracts() {
        expect(CORE_EXTRA_CONTRACT_METHOD_IDS).toContain('workspace.root.add');
        expect(CORE_EXTRA_CONTRACT_METHOD_IDS).toContain('workspace.root.remove');
        const calls: Array<[string, string]> = [];
        const host: any = {
            addWorkspaceRoot: async (value: string) => { calls.push(['add', value]); return ['/tmp/a']; },
            removeWorkspaceRoot: (value: string) => { calls.push(['remove', value]); return []; }
        };
        const find = (method: string) => CORE_EXTRA_CONTRACTS.find(contract => contract.method === method)!;
        expect(await find('workspace.root.add').handler({ params: { path: '/tmp/a' }, host } as any)).toEqual(['/tmp/a']);
        expect(await find('workspace.root.remove').handler({ params: { path: '/tmp/a' }, host } as any)).toEqual([]);
        expect(calls).toEqual([['add', '/tmp/a'], ['remove', '/tmp/a']]);
    }

    @Test('persists additional roots and tolerates missing or invalid files')
    async persistsRoots() {
        const base = await fs.mkdtemp(path.join(os.tmpdir(), 'tsdi-roots-file-'));
        const file = path.join(base, 'workspace-roots.json');
        try {
            expect(readWorkspaceRootsFile(file)).toEqual([]);
            writeWorkspaceRootsFile(file, ['/tmp/a', '/tmp/a', '/tmp/b']);
            expect(readWorkspaceRootsFile(file)).toEqual([path.resolve('/tmp/a'), path.resolve('/tmp/b')]);
            await fs.writeFile(file, 'not json', 'utf8');
            expect(readWorkspaceRootsFile(file)).toEqual([]);
            await fs.writeFile(file, '{"roots":[]}', 'utf8');
            expect(readWorkspaceRootsFile(file)).toEqual([]);
            writeWorkspaceRootsFile(undefined, ['/tmp/a']);
            expect(readWorkspaceRootsFile(undefined)).toEqual([]);
        } finally {
            await fs.rm(base, { recursive: true, force: true });
        }
    }
}
