import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentConsoleSessionState } from '../src/AgentConsoleSessionState';
import { DefaultAgentConsoleTranscriptNavigationController } from '../src/AgentConsoleTranscriptNavigation';
import { navigateAgentConsoleUserMessage } from '../src/AgentConsoleMessageNavigation';

const message = (id: string, role: string, content: string): any => ({ id, role, content, createdAt: 1 });

function setup() {
    const state = new AgentConsoleSessionState();
    state.setMessages([
        message('u1', 'user', 'first prompt'),
        message('a1', 'assistant', 'first answer'),
        message('u2', 'user', 'second prompt'),
        message('a2', 'assistant', 'second answer'),
        message('u3', 'user', 'third prompt')
    ]);
    const revealed: string[] = [];
    const transcriptNavigationController = new DefaultAgentConsoleTranscriptNavigationController(
        state,
        id => { revealed.push(id); return true; }
    );
    state.selectedMessageId = 'u3';
    return { state, transcriptNavigationController, revealed };
}

@Suite('agent console message navigation')
export class AgentConsoleMessageNavigationTest {
    @Test('previous and next move between user prompts and reveal the target')
    async movesBetweenUserPrompts() {
        const { state, transcriptNavigationController, revealed } = setup();
        navigateAgentConsoleUserMessage({ state, transcriptNavigationController }, -1);
        expect(state.selectedMessageId).toEqual('u2');
        expect(state.messagesFocused).toEqual(true);
        expect(revealed).toEqual(['u2']);
        navigateAgentConsoleUserMessage({ state, transcriptNavigationController }, 1);
        expect(state.selectedMessageId).toEqual('u3');
        expect(revealed).toEqual(['u2', 'u3']);
    }

    @Test('navigation clamps at the first and last user prompt')
    async clampsEnds() {
        const { state, transcriptNavigationController } = setup();
        state.selectedMessageId = 'u1';
        navigateAgentConsoleUserMessage({ state, transcriptNavigationController }, -1);
        expect(state.selectedMessageId).toEqual('u1');
        state.selectedMessageId = 'u3';
        navigateAgentConsoleUserMessage({ state, transcriptNavigationController }, 1);
        expect(state.selectedMessageId).toEqual('u3');
    }

    @Test('navigation starts from the last prompt when selection is not a prompt')
    async startsFromCurrentSelection() {
        const { state, transcriptNavigationController, revealed } = setup();
        state.selectedMessageId = 'a2';
        navigateAgentConsoleUserMessage({ state, transcriptNavigationController }, -1);
        expect(state.selectedMessageId).toEqual('u2');
        expect(revealed).toEqual(['u2']);
    }
}
