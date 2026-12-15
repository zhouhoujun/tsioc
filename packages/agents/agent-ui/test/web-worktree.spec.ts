import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { bindAgentWebWorktree } from '../web-console/worktree';

@Suite('web worktree bridge')
export class AgentWebWorktreeTest {
    @Test('maps /worktree actions to the gateway worktree RPCs and switches the workspace on create')
    async bridge() {
        const calls: Array<{ method: string; params: any }> = [];
        const workspaces: string[] = [];
        const state: any = {
            workspace: '/ws',
            sessionId: 's1',
            setWorkspace(next: string) {
                this.workspace = next;
                workspaces.push(next);
            }
        };
        bindAgentWebWorktree(state, {
            request: async (method: string, params: any) => {
                calls.push({ method, params });
                if (method === 'workspace.worktree.list') {
                    return { items: [{ path: '/ws/.tsdi-worktrees/a', branch: 'tsdi/a' }] };
                }
                if (method === 'workspace.worktree.create') {
                    return { action: 'create', path: '/ws/.tsdi-worktrees/a', branch: 'tsdi/a' };
                }
                return { action: method.split('.').pop() };
            }
        });
        expect(typeof state.worktreeCommand).toEqual('function');

        const listed = await state.worktreeCommand({ action: 'list' });
        expect(listed).toEqual({ action: 'list', items: [{ path: '/ws/.tsdi-worktrees/a', branch: 'tsdi/a' }] });
        expect(calls[0]).toEqual({ method: 'workspace.worktree.list', params: { workspace: '/ws' } });

        const created = await state.worktreeCommand({ action: 'create', name: 'a' });
        expect(created).toEqual({ action: 'create', path: '/ws/.tsdi-worktrees/a', branch: 'tsdi/a' });
        expect(calls[1]).toEqual({
            method: 'workspace.worktree.create',
            params: { workspace: '/ws', name: 'a', activate: true, sessionId: 's1' }
        });
        expect(workspaces).toEqual(['/ws/.tsdi-worktrees/a']);
        expect(state.workspace).toEqual('/ws/.tsdi-worktrees/a');

        const merged = await state.worktreeCommand({ action: 'merge', name: 'a' });
        expect(merged).toEqual({ action: 'merge' });
        expect(calls[2]).toEqual({
            method: 'workspace.worktree.merge',
            params: { workspace: '/ws/.tsdi-worktrees/a', name: 'a' }
        });

        const removed = await state.worktreeCommand({ action: 'remove', name: 'a', force: true });
        expect(removed).toEqual({ action: 'remove' });
        expect(calls[3]).toEqual({
            method: 'workspace.worktree.remove',
            params: { workspace: '/ws/.tsdi-worktrees/a', name: 'a', force: true }
        });

        // Workers (activate=false) create the worktree without switching the tab.
        state.workspace = '/ws';
        const worker = await state.worktreeCommand({ action: 'create', name: 'b', activate: false });
        expect(worker.action).toEqual('create');
        expect(calls[4].params).toEqual({ workspace: '/ws', name: 'b', activate: false, sessionId: 's1' });
        expect(state.workspace).toEqual('/ws');
        expect(workspaces).toEqual(['/ws/.tsdi-worktrees/a']);
    }

    @Test('persists /cd workspace switches on the gateway session')
    async workspaceSwitchPersists() {
        const calls: Array<{ method: string; params: any }> = [];
        const state: any = {
            workspace: '/ws',
            sessionId: 's1',
            sessions: [{ id: 's1', workspace: '/ws', projectKey: 'workspace:/ws' }],
            setWorkspace(next: string) { this.workspace = next; }
        };
        bindAgentWebWorktree(state, {
            request: async (method: string, params: any) => {
                calls.push({ method, params });
                return { updated: true, sessionId: 's1', workspace: params.workspace };
            }
        });
        expect(typeof state.workspaceSwitchAction).toEqual('function');
        await state.workspaceSwitchAction('/ws/next');
        expect(calls).toEqual([{ method: 'session.set_workspace', params: { sessionId: 's1', workspace: '/ws/next' } }]);
        expect(state.sessions).toEqual([{ id: 's1', workspace: '/ws/next', projectKey: 'workspace:/ws/next' }]);
    }

    @Test('worktree create updates the session workspace identity before switching')
    async createUpdatesSessionCatalog() {
        const state: any = {
            workspace: '/ws',
            sessionId: 's1',
            sessions: [{ id: 's1', workspace: '/ws', projectKey: 'workspace:/ws' }],
            setWorkspace(next: string) { this.workspace = next; }
        };
        bindAgentWebWorktree(state, {
            request: async () => ({ action: 'create', path: '/ws/.tsdi-worktrees/a', branch: 'tsdi/a' })
        });
        await state.worktreeCommand({ action: 'create', name: 'a' });
        expect(state.workspace).toEqual('/ws/.tsdi-worktrees/a');
        expect(state.sessions).toEqual([{ id: 's1', workspace: '/ws/.tsdi-worktrees/a', projectKey: 'workspace:/ws/.tsdi-worktrees/a' }]);
    }
}
