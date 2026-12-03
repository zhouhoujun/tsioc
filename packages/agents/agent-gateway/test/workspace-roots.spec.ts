import expect = require('expect');
import * as os from 'os';
import * as path from 'path';
import { Suite, Test } from '@tsdi/unit';
import { collectWorkspaceRoots, matchWorkspaceRoot } from '../src/app-rpc/workspace-roots';
import { createSession } from '../src/app-rpc/bootstrap-rpc';
import { applySessionWorkspace } from '../src/app-rpc/workspace-session';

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
        await expect(applySessionWorkspace(host, 's3', '/not/allowed')).rejects.toThrow();
        expect(writes).toEqual([['s1', path.resolve(extra)], ['s2', path.resolve(root)]]);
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
}
