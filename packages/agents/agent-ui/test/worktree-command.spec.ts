import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { parseWorktreeArgs, runWorktreeCommand } from '../src/AgentConsoleWorktreeCommands';

function context(result: any): any {
    const notices: string[] = [];
    const overlays: Array<{ title: string; lines: string[] }> = [];
    return {
        notices,
        overlays,
        translator: null,
        notify: (message: string) => notices.push(message),
        state: {
            worktreeCommand: async () => result,
            openTextOverlay: (title: string, lines: string[]) => overlays.push({ title, lines })
        }
    };
}

@Suite('/worktree command')
export class WorktreeCommandTest {
    @Test('parses create/list/merge/remove forms')
    parses() {
        expect(parseWorktreeArgs('feature-a')).toEqual({ action: 'create', name: 'feature-a', force: false });
        expect(parseWorktreeArgs('list')).toEqual({ action: 'list', name: undefined, force: false });
        expect(parseWorktreeArgs('merge feature-a')).toEqual({ action: 'merge', name: 'feature-a', force: false });
        expect(parseWorktreeArgs('remove feature-a --force')).toEqual({ action: 'remove', name: 'feature-a', force: true });
    }

    @Test('creates, lists and merges through the host port')
    async runs() {
        const created = context({ action: 'create', path: '/ws/.worktrees/a', branch: 'tsdi/a' });
        await runWorktreeCommand(created, 'a');
        expect(created.notices[0]).toContain('/ws/.worktrees/a');

        const listed = context({ action: 'list', items: [{ path: '/ws/.worktrees/a', branch: 'tsdi/a' }] });
        await runWorktreeCommand(listed, 'list');
        expect(listed.overlays[0].title).toEqual('Worktrees');
        expect(listed.overlays[0].lines.join('\n')).toContain('tsdi/a');

        const merged = context({ action: 'merge' });
        await runWorktreeCommand(merged, 'merge a');
        expect(merged.notices[0]).toContain('Merged');
    }

    @Test('parses the --startup opt-in without changing the other forms')
    parsesStartup() {
        expect(parseWorktreeArgs('create feature-b --startup')).toEqual({
            action: 'create', name: 'feature-b', force: false, startup: true
        });
        expect(parseWorktreeArgs('feature-b --startup').startup).toEqual(true);
        expect(parseWorktreeArgs('list --startup')).toEqual({ action: 'list', name: undefined, force: false, startup: true });
        expect(parseWorktreeArgs('feature-b').startup).toEqual(undefined);
    }

    @Test('create --startup reads the source workspace script and runs it in the new worktree')
    async startup() {
        const calls: any[] = [];
        const infoScopes: any[] = [];
        const invoked: Array<{ name: string; input: any; workspace?: string }> = [];
        const outputs: Array<{ command: string; text: string }> = [];
        const notices: string[] = [];
        const activated: string[] = [];
        let title = '';
        let choice = 'run';
        const ctx: any = {
            workspace: '/ws/source',
            translator: null,
            notify: (message: string) => notices.push(message),
            state: {
                worktreeCommand: async (request: any) => {
                    calls.push(request);
                    return { action: 'create', path: '/ws/worktrees/a', branch: 'tsdi/a' };
                }
            },
            appRpc: {
                request: async (method: string, params: any) => {
                    expect(method).toEqual('workspace.info');
                    infoScopes.push(params);
                    return { workspace: params.workspace, metadata: { startup: 'npm run dev' } };
                }
            },
            rpcRequestContext: () => undefined,
            select: async (selectTitle: string) => { title = selectTitle; return choice; },
            isTurnInProgress: () => false,
            notifyBusyState: () => notices.push('busy'),
            activateTool: async (name: string) => { activated.push(name); return true; },
            invokeTool: async (name: string, input: any, workspace?: string) => {
                invoked.push({ name, input, workspace });
                return { stdout: 'dev server started', stderr: '', exitCode: 0 };
            },
            pushCommandOutput: (command: string, text: string) => outputs.push({ command, text })
        };

        expect(await runWorktreeCommand(ctx, 'a --startup')).toEqual(true);
        // The host port never receives the console-only flag.
        expect(calls).toEqual([{ action: 'create', name: 'a', force: false }]);
        // The script lives in the source workspace, which is read before the switch.
        expect(infoScopes).toEqual([{ workspace: '/ws/source' }]);
        expect(title).toContain('worktree a');
        expect(activated).toEqual(['terminal']);
        expect(invoked).toEqual([{ name: 'terminal', input: { command: 'npm run dev' }, workspace: '/ws/worktrees/a' }]);
        expect(outputs).toEqual([{ command: 'worktree startup', text: 'dev server started' }]);
        expect(notices.some(message => message.includes('/ws/worktrees/a'))).toEqual(true);

        // Cancelling the confirmation creates the worktree but never runs it.
        choice = 'cancel';
        invoked.length = 0;
        expect(await runWorktreeCommand(ctx, 'a --startup')).toEqual(true);
        expect(invoked).toEqual([]);
    }

    @Test('create --startup guards empty scripts, running turns and missing tool ports')
    async startupGuards() {
        const notices: string[] = [];
        const base: any = {
            workspace: '/ws/source',
            translator: null,
            notify: (message: string) => notices.push(message),
            state: { worktreeCommand: async () => ({ action: 'create', path: '/ws/worktrees/a', branch: 'tsdi/a' }) },
            appRpc: { request: async () => ({ workspace: '/ws/source', metadata: {} }) },
            rpcRequestContext: () => undefined,
            select: async () => 'run',
            isTurnInProgress: () => false,
            notifyBusyState: () => notices.push('busy'),
            activateTool: async () => true,
            invokeTool: async () => ({ exitCode: 0 }),
            pushCommandOutput: () => undefined
        };
        expect(await runWorktreeCommand(base, 'a --startup')).toEqual(true);
        expect(notices.some(message => message.includes('No worktree startup script'))).toEqual(true);

        base.appRpc = { request: async () => ({ workspace: '/ws/source', metadata: { startup: 'npm test' } }) };
        base.isTurnInProgress = () => true;
        expect(await runWorktreeCommand(base, 'a --startup')).toEqual(true);
        expect(notices).toContain('busy');

        base.isTurnInProgress = () => false;
        base.invokeTool = undefined;
        expect(await runWorktreeCommand(base, 'a --startup')).toEqual(true);
        expect(notices.some(message => message.includes('terminal tool unavailable'))).toEqual(true);
    }
}
