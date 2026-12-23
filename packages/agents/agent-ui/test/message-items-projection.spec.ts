import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { InMemoryCommandExecutionControl } from '@tsdi/agent';
import { AgentConsoleMessagesPanelComponent, AgentConsoleSessionState } from '../src';

function message(id: string, role: 'user' | 'assistant', content: string, createdAt: number): any {
    return { id, role, content, createdAt };
}

function history(prefix: string, count: number, start = 0): any[] {
    return Array.from({ length: count }, (_value, index) => {
        const ordinal = start + index;
        return ordinal % 2 === 0
            ? message(`${prefix}-${ordinal}`, 'user', `${prefix} request ${ordinal}`, ordinal)
            : message(`${prefix}-${ordinal}`, 'assistant', `${prefix} answer ${ordinal}\nsecond line`, ordinal);
    });
}

@Suite('agent console message item projection')
export class AgentConsoleMessageItemsProjectionTest {
    @Test('prepending history re-parses only the new page and keeps the tail items')
    prependReusesTailItems() {
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        state.configure({ sessionId: 'history-session', workspace: '' });
        // Leaving follow renders the loaded transcript in full (no tail window).
        state.transcriptFollowProvider = () => false;
        state.transcriptFollowing = false;
        const panel = new AgentConsoleMessagesPanelComponent(state);

        const initial = history('new', 50, 100);
        state.setMessages(initial);
        const before = panel.messageItems;
        expect(before.length).toEqual(initial.length);

        const older = history('old', 50, 0);
        state.setMessages([...older, ...initial]);
        const after = panel.messageItems;
        expect(after.length).toEqual(older.length + initial.length);

        // The first old row can change its spacer because its predecessor is
        // new; every later old row keeps its previously parsed item.
        for (let index = 1; index < before.length; index++) {
            expect(after[older.length + index]).toBe(before[index]);
        }
        expect(after[older.length]).not.toBe(before[0]);
        expect(after[0].lines.length).toBeGreaterThan(0);
        expect(String(after[older.length - 1].lines[0]?.messageId)).toEqual('old-49');
    }

    @Test('appending a new message still re-renders only the moving tail')
    appendKeepsEarlierItems() {
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        state.configure({ sessionId: 'append-session', workspace: '' });
        state.transcriptFollowProvider = () => false;
        state.transcriptFollowing = false;
        const panel = new AgentConsoleMessagesPanelComponent(state);

        const initial = history('base', 20, 0);
        state.setMessages(initial);
        const before = panel.messageItems;

        state.setMessages([...initial, message('base-20', 'user', 'next request', 20)]);
        const after = panel.messageItems;
        expect(after.length).toEqual(before.length + 1);
        for (let index = 0; index < before.length; index++) {
            expect(after[index]).toBe(before[index]);
        }
    }
    @Test('reused or newly appended items keep turn metadata after an empty render')
    turnMetadataSurvivesProjectionReuse() {
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        state.configure({ sessionId: 'turn-session', workspace: '' });
        state.transcriptFollowProvider = () => false;
        state.transcriptFollowing = false;
        const panel = new AgentConsoleMessagesPanelComponent(state);

        // The initial empty bind caches an empty projection (the real mount path).
        expect(panel.messageItems).toEqual([]);
        state.setMessages([
            message('u1', 'user', 'first', 1),
            message('a1', 'assistant', 'one', 2)
        ]);
        const first = panel.messageItems;
        expect(first.map(item => item.turnIndex)).toEqual([1, 1]);
        expect(first.map(item => !!item.turnStart)).toEqual([true, false]);

        state.setMessages([
            message('u1', 'user', 'first', 1),
            message('a1', 'assistant', 'one', 2),
            message('u2', 'user', 'second', 3),
            message('a2', 'assistant', 'two', 4)
        ]);
        const appended = panel.messageItems;
        expect(appended.map(item => item.turnIndex)).toEqual([1, 1, 2, 2]);
        expect(appended.map(item => !!item.turnStart)).toEqual([true, false, true, false]);
    }

}
