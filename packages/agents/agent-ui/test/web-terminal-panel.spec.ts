import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentWebTerminalComponent } from '../web/terminal-panel';

@Suite('web workbench terminal panel')
export class WebTerminalPanelTest {
    @Test('runs commands through the workspace terminal service and keeps output entries')
    async runsCommands() {
        const calls: Array<{ command: string; sessionId: string; workspace: string }> = [];
        let fail = false;
        const service: any = {
            runTerminal: async (command: string, sessionId: string, workspace: string) => {
                calls.push({ command, sessionId, workspace });
                if (fail) throw new Error('terminal denied');
                return { stdout: `out:${command}`, stderr: '', exitCode: 0, timedOut: false, cwd: workspace };
            }
        };
        const component = new AgentWebTerminalComponent({ baseUrl: 'http://127.0.0.1:1', locale: 'en' } as any, service);
        component.sessionId = 's1';
        component.workspacePath = '/ws';
        component.updateCommand({ target: { value: 'echo hi' } } as any);
        await component.run();
        expect(calls).toEqual([{ command: 'echo hi', sessionId: 's1', workspace: '/ws' }]);
        expect(component.command).toEqual('');
        expect(component.entries.length).toEqual(1);
        expect(component.entries[0].command).toEqual('echo hi');
        expect(component.entries[0].stdout).toEqual('out:echo hi');
        expect(component.entries[0].running).toEqual(false);

        fail = true;
        component.updateCommand({ target: { value: 'rm -rf x' } } as any);
        await component.run();
        expect(component.entries.length).toEqual(2);
        expect(component.entries[1].stderr).toEqual('terminal denied');
        expect(component.entries[1].exitCode).toEqual(1);

        component.updateCommand({ target: { value: '   ' } } as any);
        await component.run();
        expect(component.entries.length).toEqual(2);
        component.clear();
        expect(component.entries).toEqual([]);
    }

    @Test('recalls command history with up and down while preserving the draft')
    runsHistory() {
        const component = new AgentWebTerminalComponent({ baseUrl: 'http://127.0.0.1:1', locale: 'en' } as any, { runTerminal: async () => undefined } as any);
        const key = (name: string) => {
            const event: any = { key: name, prevented: false, preventDefault() { event.prevented = true; } };
            component.onKeydown(event);
            return event;
        };
        component.command = 'first';
        (component as any).history = ['first', 'second'];
        component.updateCommand({ target: { value: 'draft' } } as any);
        expect(component.command).toEqual('draft');
        expect(key('ArrowUp').prevented).toEqual(true);
        expect(component.command).toEqual('second');
        key('ArrowUp');
        expect(component.command).toEqual('first');
        key('ArrowDown');
        expect(component.command).toEqual('second');
        key('ArrowDown');
        expect(component.command).toEqual('draft');
        expect(component.webText('terminalExit', { code: 2 })).toEqual('exit 2');
    }
}
