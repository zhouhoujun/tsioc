import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { buildAgentAppRpcCapabilities } from '../src/app-rpc/capabilities';
import {
    createWorkspaceWorktree,
    listWorkspaceWorktrees,
    mergeWorkspaceWorktree,
    removeWorkspaceWorktree
} from '../src/app-rpc/workspace-worktree-rpc';

function git(cwd: string, ...args: string[]): void {
    execFileSync('git', args, { cwd, stdio: 'ignore' });
}

function gitWorkspace(): string {
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-worktree-'));
    git(workspace, 'init', '-q');
    git(workspace, 'config', 'user.email', 'test@example.com');
    git(workspace, 'config', 'user.name', 'Test');
    fs.writeFileSync(path.join(workspace, 'README.md'), 'base\n');
    git(workspace, 'add', '.');
    git(workspace, 'commit', '-q', '-m', 'base');
    return workspace;
}

function host(workspace: string) {
    const workspaceCalls: Array<{ sessionId: string; workspace: string }> = [];
    const ensured: string[] = [];
    return {
        options: { workspaceRoots: [workspace] },
        resolveWorkspace: () => workspace,
        ensureSessionAccess: async (sessionId: string) => { ensured.push(sessionId); },
        setSessionWorkspace: async (sessionId: string, next: string) => { workspaceCalls.push({ sessionId, workspace: next }); },
        workspaceCalls,
        ensured
    };
}

@Suite('Gateway workspace.worktree RPCs')
export class WorkspaceWorktreeRpcTest {
    @Test('advertises the workspace worktree methods')
    async capabilities() {
        const methods: string[] = buildAgentAppRpcCapabilities().methods;
        for (const method of [
            'workspace.worktree.list',
            'workspace.worktree.create',
            'workspace.worktree.merge',
            'workspace.worktree.remove'
        ]) {
            expect(methods).toContain(method);
        }
    }

    @Test('creates, lists, merges and removes a managed worktree and switches the session workspace')
    async roundTrip() {
        const workspace = gitWorkspace();
        try {
            const fake = host(workspace);
            const created = await createWorkspaceWorktree(fake as any, { workspace, name: 'feature-a', sessionId: 's1' }, {} as any);
            expect(created.action).toEqual('create');
            expect(created.branch).toEqual('tsdi/feature-a');
            expect(created.path).toEqual(path.join(workspace, '.tsdi-worktrees', 'feature-a'));
            expect(fake.ensured).toEqual(['s1']);
            expect(fake.workspaceCalls).toEqual([{ sessionId: 's1', workspace: created.path }]);

            const listed = await listWorkspaceWorktrees(fake as any, { workspace });
            expect(listed.items.some((item: any) => item.path === created.path && item.branch === 'tsdi/feature-a')).toEqual(true);

            // Commit inside the worktree, then merge it back through the RPC.
            fs.writeFileSync(path.join(created.path, 'feature.txt'), 'isolated\n');
            git(created.path, 'add', '.');
            git(created.path, 'commit', '-q', '-m', 'feature');
            const merged = await mergeWorkspaceWorktree(fake as any, { workspace, name: 'feature-a' });
            expect(merged.action).toEqual('merge');
            expect(fs.existsSync(path.join(workspace, 'feature.txt'))).toEqual(true);

            const removed = await removeWorkspaceWorktree(fake as any, { workspace, name: 'feature-a', force: true });
            expect(removed.action).toEqual('remove');
            expect(fs.existsSync(created.path)).toEqual(false);
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('activate=false creates the worktree without switching the session workspace')
    async createWithoutActivate() {
        const workspace = gitWorkspace();
        try {
            const fake = host(workspace);
            const created = await createWorkspaceWorktree(fake as any, { workspace, name: 'scratch', sessionId: 's1', activate: false }, {} as any);
            expect(created.action).toEqual('create');
            expect(fake.workspaceCalls).toEqual([]);
            expect(fake.ensured).toEqual([]);
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
        }
    }

    @Test('rejects workspaces outside the gateway roots')
    async rejectsOutsideWorkspace() {
        const workspace = gitWorkspace();
        const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'gateway-worktree-outside-'));
        try {
            const fake = host(workspace);
            let error: any;
            try {
                await listWorkspaceWorktrees(fake as any, { workspace: outside });
            } catch (caught) {
                error = caught;
            }
            expect(!!error).toEqual(true);
            expect(String(error?.message || '')).toContain('not allowed by this gateway');
        } finally {
            fs.rmSync(workspace, { recursive: true, force: true });
            fs.rmSync(outside, { recursive: true, force: true });
        }
    }
}
