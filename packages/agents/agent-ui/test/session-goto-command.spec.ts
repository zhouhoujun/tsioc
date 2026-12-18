import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentConsoleSessionState } from '../src/AgentConsoleSessionState';
import { runGotoCommand } from '../src/AgentConsoleGotoCommands';

const message = (id: string, role: string, content: string, createdAt: number, metadata?: any): any =>
    ({ id, role, content, createdAt, ...(metadata ? { metadata } : {}) });

function createHost(messages: any[], picked?: string) {
    const state = new AgentConsoleSessionState();
    state.setMessages(messages);
    const notices: string[] = [];
    const selections: Array<{ title: string; options: any[]; index: number; hint?: string }> = [];
    const host: any = {
        state,
        notices,
        selections,
        translator: undefined,
        notify: (value: string) => notices.push(value),
        select: async (title: string, options: any[], index: number, hint?: string) => {
            selections.push({ title, options, index, hint });
            return picked ?? options[0]?.value;
        }
    };
    return host;
}

@Suite('agent console goto command')
export class AgentConsoleGotoCommandTest {
    @Test('lists user prompts newest first with localized timestamps')
    async listsPrompts() {
        const host = createHost([
            message('u1', 'user', 'first prompt', Date.UTC(2026, 11, 18, 10, 0, 0)),
            message('a1', 'assistant', 'answer', Date.UTC(2026, 11, 18, 10, 0, 5)),
            message('u2', 'user', 'second\nprompt', Date.UTC(2026, 11, 18, 10, 1, 0))
        ], '');
        const revealed: string[] = [];
        host.state.revealMessageAction = (id: string) => { revealed.push(id); return true; };
        await runGotoCommand(host);
        expect(host.selections.length).toEqual(1);
        const options = host.selections[0].options;
        expect(options.map((option: any) => option.value)).toEqual(['u2', 'u1']);
        expect(options[0].label).toEqual('second prompt');
        expect(options[0].description).toContain('2026');
        expect(host.selections[0].title).toEqual('Jump to message');
        expect(revealed).toEqual([]);
    }

    @Test('selecting a prompt focuses and reveals its transcript row')
    async revealsSelectedPrompt() {
        const host = createHost([
            message('u1', 'user', 'first prompt', 1),
            message('a1', 'assistant', 'answer', 2),
            message('u2', 'user', 'second prompt', 3)
        ], 'u1');
        const revealed: string[] = [];
        host.state.revealMessageAction = (id: string) => { revealed.push(id); return true; };
        const done = await runGotoCommand(host);
        expect(done).toEqual(true);
        expect(host.state.selectedMessageId).toEqual('u1');
        expect(host.state.messagesFocused).toEqual(true);
        expect(revealed).toEqual(['u1']);
    }

    @Test('query filters prompts and reports when nothing matches')
    async filtersByQuery() {
        const host = createHost([
            message('u1', 'user', 'Fix the parser', 1),
            message('u2', 'user', 'Review the docs', 2)
        ], '');
        await runGotoCommand(host, 'DOCS');
        expect(host.selections.length).toEqual(1);
        expect(host.selections[0].options.map((option: any) => option.value)).toEqual(['u2']);
        const none = createHost([message('u1', 'user', 'Fix the parser', 1)]);
        await runGotoCommand(none, 'missing');
        expect(none.selections.length).toEqual(0);
        expect(none.notices.at(-1)).toContain('No prompts match');
    }

    @Test('ignores assistant rows, synthetic rows, and command executions')
    async ignoresNonPromptRows() {
        const host = createHost([
            message('u1', 'user', 'real prompt', 1),
            message('a1', 'assistant', 'answer', 2),
            message('__plan_todo_inline__', 'user', 'synthetic', 3),
            message('cmd1', 'user', '/review', 4, { uiKind: 'command-execution' })
        ], '');
        await runGotoCommand(host);
        expect(host.selections[0].options.map((option: any) => option.value)).toEqual(['u1']);
    }

    @Test('reports when the session has no prompts and cancelling does not reveal')
    async emptyAndCancel() {
        const empty = createHost([message('a1', 'assistant', 'answer', 1)]);
        await runGotoCommand(empty);
        expect(empty.selections.length).toEqual(0);
        expect(empty.notices.at(-1)).toContain('No prompts');
        const host = createHost([message('u1', 'user', 'first prompt', 1)], '');
        host.state.selectedMessageId = '';
        host.select = async () => undefined;
        const revealed: string[] = [];
        host.state.revealMessageAction = (id: string) => { revealed.push(id); return true; };
        await runGotoCommand(host);
        expect(revealed).toEqual([]);
        expect(host.state.selectedMessageId).toEqual('');
    }
}
