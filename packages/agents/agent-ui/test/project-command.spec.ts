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

    @Test('renders settings with the shared field schema instead of raw JSON')
    async settings(): Promise<void> {
        const messages: string[] = [];
        const ctx: any = {
            workspace: '/work/project',
            appRpc: { request: async (method: string) => {
                if (method === 'workspace.info') {
                    return {
                        workspace: '/work/project',
                        git: { available: true, branch: 'main', modified: 3 },
                        metadata: { name: 'Acme', icon: 'folder' }
                    };
                }
                throw new Error(`unexpected ${method}`);
            } },
            notify: (message: string) => messages.push(message)
        };
        expect(await runProjectCommand(ctx, 'settings')).toEqual(true);
        expect(messages[0]).toContain('/work/project');
        expect(messages[0]).toContain('Project name: Acme');
        expect(messages[0]).toContain('Project icon: folder');
        expect(messages[0]).toContain('Project color: (empty)');
    }

    @Test('rejects unknown fields and reports the usage line')
    async unknownField(): Promise<void> {
        const messages: string[] = [];
        const ctx: any = {
            workspace: '/work/project',
            appRpc: { request: async () => ({}) },
            notify: (message: string) => messages.push(message)
        };
        expect(await runProjectCommand(ctx, 'set branch main')).toEqual(true);
        expect(messages[0]).toContain('/project info | settings | set');
    }

    @Test('startup preview does not execute and run requires confirmation')
    async startup(): Promise<void> {
        const invoked: Array<{ name: string; input: any }> = [];
        const outputs: Array<{ command: string; text: string; kind?: string }> = [];
        const notices: string[] = [];
        let selected = '';
        let answer = 'run';
        const metadata = { startup: 'npm run dev' };
        const ctx: any = {
            workspace: '/work/project',
            appRpc: { request: async (method: string) => method === 'workspace.info'
                ? { workspace: '/work/project', git: { available: true, branch: 'main', modified: 0 }, metadata }
                : metadata },
            notify: (message: string) => notices.push(message),
            pushCommandOutput: (command: string, text: string, kind?: string) => outputs.push({ command, text, kind }),
            select: async (title: string, options: Array<{ label: string }>) => { selected = options[0].label; return answer; },
            invokeTool: async (name: string, input: any) => {
                invoked.push({ name, input });
                return { stdout: 'dev server started', stderr: '', exitCode: 0 };
            },
            isTurnInProgress: () => false,
            notifyBusyState: () => notices.push('busy')
        };

        expect(await runProjectCommand(ctx, 'startup')).toEqual(true);
        expect(invoked).toEqual([]);
        expect(notices[0]).toContain('npm run dev');

        answer = 'cancel';
        expect(await runProjectCommand(ctx, 'startup run')).toEqual(true);
        expect(invoked).toEqual([]);
        expect(selected).toEqual('Run once');

        answer = 'run';
        expect(await runProjectCommand(ctx, 'startup run')).toEqual(true);
        expect(invoked).toEqual([{ name: 'terminal', input: { command: 'npm run dev' } }]);
        expect(outputs).toEqual([{ command: 'project startup', text: 'dev server started', kind: 'result' }]);
    }

    @Test('startup refuses to run without a script, while busy, or without the tool')
    async startupGuards(): Promise<void> {
        const notices: string[] = [];
        const base: any = {
            workspace: '/work/project',
            appRpc: { request: async () => ({ workspace: '/work/project', git: { available: false, modified: 0 }, metadata: {} }) },
            notify: (message: string) => notices.push(message),
            pushCommandOutput: () => undefined,
            select: async () => 'run',
            invokeTool: async () => ({ exitCode: 0 }),
            isTurnInProgress: () => false,
            notifyBusyState: () => notices.push('busy')
        };
        expect(await runProjectCommand(base, 'startup run')).toEqual(true);
        expect(notices[0]).toContain('No worktree startup script');

        base.appRpc = { request: async () => ({ workspace: '/work/project', git: { available: false, modified: 0 }, metadata: { startup: 'npm test' } }) };
        base.isTurnInProgress = () => true;
        expect(await runProjectCommand(base, 'startup run')).toEqual(true);
        expect(notices).toContain('busy');

        base.isTurnInProgress = () => false;
        base.invokeTool = undefined;
        expect(await runProjectCommand(base, 'startup run')).toEqual(true);
        expect(notices.some(message => message.includes('terminal tool unavailable'))).toEqual(true);
    }
}
