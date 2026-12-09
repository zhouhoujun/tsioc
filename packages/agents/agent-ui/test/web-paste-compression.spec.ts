import { InMemoryCommandExecutionControl } from '@tsdi/agent';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentConsoleInputPanelComponent, AgentConsoleSessionState } from '../src';
import {
    consumeAgentConsolePastedText,
    detectAgentConsolePasteInsertion,
    expandAgentConsolePastedText,
    shouldCompressAgentConsolePaste
} from '../src/AgentConsolePastedText';
import { queueDraft } from '../src/AgentConsoleQueuedPrompts';
import { setPendingQuestion, submitPendingQuestionInput } from '../src/AgentConsoleQuestionState';

function createState(): AgentConsoleSessionState {
    const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
    state.configure({ sessionId: 'root', workspace: '' });
    return state;
}

function textarea(value: string): HTMLTextAreaElement {
    return {
        value,
        selectionStart: value.length,
        setSelectionRange: () => undefined,
        focus: () => undefined
    } as unknown as HTMLTextAreaElement;
}

/**
 * The browser composer shares the TUI draft, so large pastes must be detected
 * from the textarea input event (file pastes are already intercepted earlier)
 * and expanded before the prompt is sent.
 */
@Suite('web composer paste compression')
export class WebPasteCompressionTest {
    @Test('large paste diff collapses to an inline placeholder')
    largePasteCollapses() {
        const state = createState();
        const panel = new AgentConsoleInputPanelComponent(state);

        panel.onInput({ target: textarea('alpha\nbeta\ngamma\ndelta') } as any);

        expect(state.pastedTextParts.length).toBe(1);
        expect(state.input).not.toContain('alpha');
        expect(state.input).toContain('4');
        expect(state.input.endsWith(' ')).toBe(true);
    }

    @Test('small multi-line paste stays inline')
    smallPasteStaysInline() {
        const state = createState();
        const panel = new AgentConsoleInputPanelComponent(state);

        panel.onInput({ target: textarea('line1\nline2') } as any);

        expect(state.pastedTextParts).toEqual([]);
        expect(state.input).toBe('line1\nline2');
    }

    @Test('pasting over a selection replaces it with the placeholder')
    replacesSelection() {
        const state = createState();
        state.setInput('start end', 5);
        const panel = new AgentConsoleInputPanelComponent(state);
        const after = 'start alpha\nbeta\ngamma end';

        panel.onInput({ target: textarea(after) } as any);

        expect(state.pastedTextParts.length).toBe(1);
        expect(state.input).toContain('3');
        expect(state.input.startsWith('start ')).toBe(true);
        expect(state.input.endsWith(' end')).toBe(true);
        expect(state.input).not.toContain('alpha');
    }

    @Test('compressed draft expands to the original text at submit')
    expandsOnSubmit() {
        const state = createState();
        const panel = new AgentConsoleInputPanelComponent(state);

        panel.onInput({ target: textarea('alpha\nbeta\ngamma\ndelta') } as any);
        const prompt = consumeAgentConsolePastedText(state, state.input.trim());

        expect(prompt).toBe('alpha\nbeta\ngamma\ndelta');
        expect(state.pastedTextParts).toEqual([]);
    }

    @Test('pasting the same text again expands the existing placeholder')
    repeatsExpandPlaceholder() {
        const state = createState();
        const panel = new AgentConsoleInputPanelComponent(state);
        const payload = 'alpha\nbeta\ngamma\ndelta';

        panel.onInput({ target: textarea(payload) } as any);
        expect(state.pastedTextParts.length).toBe(1);
        const placeholderDraft = state.input;

        panel.onInput({ target: textarea(`${placeholderDraft}${payload}`) } as any);

        expect(state.pastedTextParts).toEqual([]);
        expect(state.input).toBe(`${payload} `);
    }

    @Test('duplicate placeholders expand in draft order, not part array order')
    duplicatesExpandInDraftOrder() {
        const placeholder = '[Pasted ~3 lines]';
        const text = `${placeholder} and ${placeholder}`;
        const parts = [
            { placeholder, text: 'second', start: 20 },
            { placeholder, text: 'first', start: 0 }
        ];

        expect(expandAgentConsolePastedText(text, parts)).toBe('first and second');
    }

    @Test('paste threshold matches the composer default (3 lines or 150+ chars)')
    pastesThreshold() {
        expect(shouldCompressAgentConsolePaste('one\ntwo')).toBe(false);
        expect(shouldCompressAgentConsolePaste('one\ntwo\nthree')).toBe(true);
        expect(shouldCompressAgentConsolePaste('x'.repeat(150))).toBe(false);
        expect(shouldCompressAgentConsolePaste('x'.repeat(151))).toBe(true);
    }

    @Test('input diff reports only inserted text')
    diffReportsInsertions() {
        const insertion = detectAgentConsolePasteInsertion('ab', 'aXYb');
        expect(insertion).toEqual({ start: 1, removed: 0, text: 'XY' });
        expect(detectAgentConsolePasteInsertion('abc', 'ac')).toEqual(undefined);
    }

    @Test('pasting the same line count before an existing placeholder keeps draft order')
    pasteBeforeExistingPlaceholderKeepsOrder() {
        const state = createState();
        const panel = new AgentConsoleInputPanelComponent(state);
        const first = 'one\ntwo\nthree';

        panel.onInput({ target: textarea(first) } as any);
        expect(state.pastedTextParts.length).toBe(1);

        state.inputCursor = 0;
        const before = state.input;
        panel.onInput({ target: textarea(`two-a\ntwo-b\ntwo-c${before}`) } as any);

        expect(state.pastedTextParts.length).toBe(2);
        expect(consumeAgentConsolePastedText(state, state.input.trim()))
            .toBe(`two-a\ntwo-b\ntwo-c ${first}`);
    }

    @Test('queued drafts store expanded text, not the placeholder')
    async queuedDraftExpandsPaste() {
        const state = createState();
        const panel = new AgentConsoleInputPanelComponent(state);
        panel.onInput({ target: textarea('alpha\nbeta\ngamma\ndelta') } as any);
        const host: any = {
            state,
            queuedPrompts: new Map<string, any[]>(),
            isTurnInProgress: () => true,
            notify: () => undefined
        };

        expect(queueDraft(host)).toBe(true);

        const queued = host.queuedPrompts.get(state.sessionId) || [];
        expect(String(queued[0]?.input || '').trim()).toBe('alpha\nbeta\ngamma\ndelta');
        expect(state.pastedTextParts).toEqual([]);
    }

    @Test('pending-question answers expand a leftover paste placeholder')
    async pendingQuestionExpandsPaste() {
        const state = createState();
        setPendingQuestion(state, {
            questionId: 'q1',
            sessionId: state.sessionId,
            question: 'Which one?',
            options: ['a', 'b'],
            severity: 'low',
            updatedAt: Date.now(),
            status: 'pending'
        });
        state.input = '[Pasted ~3 lines]';
        state.pastedTextParts = [{ placeholder: '[Pasted ~3 lines]', text: 'x\ny\nz', start: 0 }];
        let answered = '';
        state.questionAction = async request => { answered = String(request.answer || ''); };

        expect(await submitPendingQuestionInput(state)).toBe(true);

        expect(answered).toBe('x\ny\nz');
        expect(state.pastedTextParts).toEqual([]);
    }
}
