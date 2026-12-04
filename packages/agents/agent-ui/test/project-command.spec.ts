import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { runProjectCommand } from '../src/AgentConsoleProjectCommands';

@Suite('project command')
export class ProjectCommandTest {
    @Test('uses shared workspace RPC and preserves other metadata when editing')
    async edits(): Promise<void> {
        const calls: Array<{ method: string; params: any }> = [];
        const messages: string[] = [];
        const ctx: any = {
            workspace: '/work/project',
            appRpc: { request: async (method: string, params: any) => {
                calls.push({ method, params });
                return method === 'workspace.project.get' ? { icon: 'folder', name: 'Old' } : {};
            } },
            notify: (message: string) => messages.push(message)
        };
        expect(await runProjectCommand(ctx, 'set name New Project')).toEqual(true);
        expect(calls).toEqual([
            { method: 'workspace.project.get', params: { workspace: '/work/project' } },
            { method: 'workspace.project.set', params: { metadata: { icon: 'folder', name: 'New Project' }, workspace: '/work/project' } }
        ]);
        expect(messages.length).toEqual(1);
    }
}
