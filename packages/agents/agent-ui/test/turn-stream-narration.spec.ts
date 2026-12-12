import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import type { AgentMessage } from '@tsdi/agent';
import {
    AgentConsoleTurnStreamHost,
    AgentConsoleTurnStreamState,
    consumeStreamChunkView,
    consumeStreamEventChunkView,
    forceStreamingAssistantMessageFlush,
    runTurnStreamView
} from '../src/AgentConsoleTurnStreamController';
import { presentAgentConsoleSessionContent, projectAgentConsoleExecutionMainline } from '../src/AgentConsoleSessionContentPresenter';
import { clearStreamingMessageState } from '../src/AgentConsoleTurnBackground';

/**
 * Regression coverage for the narration/final-answer fusion defect.
 *
 * A single turn can contain many tool rounds, and the model narrates before each
 * one. Every text chunk of the whole turn was appended onto ONE assistant row, so
 * interim narrations fused into the final answer without a separator
 * (`...what exists.` + `domain.ts was summarized...` -> `exists.domain.ts`).
 */
function createFakeHost(): AgentConsoleTurnStreamHost {
    const messages: AgentMessage[] = [];
    const eventRows = new Map<string, number>();

    const createUiEventRow = (content: string, options: any = {}): AgentMessage => ({
        id: `ui-event-${eventRows.size + 1}`,
        role: 'assistant',
        content,
        createdAt: Date.now(),
        metadata: {
            uiKind: 'event',
            uiEventType: options.eventType || 'state',
            uiEventLabel: options.label || 'state',
            uiEventKey: options.eventKey,
            status: options.status || 'running'
        }
    });

    const state: any = {
        sessionId: 'session-1',
        status: 'running',
        messages,
        setMessages: (next: AgentMessage[]) => {
            messages.length = 0;
            messages.push(...next);
        },
        setTokenUsage: () => undefined,
        setStatus: () => undefined,
        setContextPreparation: () => undefined,
        pushActivity: () => undefined,
        summarize: (value: string) => String(value || '').slice(0, 40),
        qualifyUiEventKey: (key: string) => key,
        // Mirrors AgentConsoleSessionState: both ui-event writers append at the tail.
        appendUiEventMessage: (content: string, options: any = {}) => {
            const text = String(content || '').trim();
            if (!text) {
                return;
            }
            const row = createUiEventRow(text, options);
            if (options.eventKey) {
                eventRows.set(options.eventKey, messages.length);
            }
            messages.push(row);
        },
        upsertUiEventMessage: (eventKey: string, content: string, options: any = {}) => {
            const text = String(content || '').trim();
            if (!text) {
                return;
            }
            const existingIndex = eventRows.get(eventKey);
            if (existingIndex != null && existingIndex < messages.length) {
                messages[existingIndex] = createUiEventRow(text, { ...options, eventKey });
                return;
            }
            const row = createUiEventRow(text, { ...options, eventKey });
            eventRows.set(eventKey, messages.length);
            messages.push(row);
        },
        upsertPendingApproval: () => undefined,
        requestApprovalAttention: () => undefined
    };

    return {
        state,
        destroyed: false,
        updateTerminalTitle: () => undefined,
        refreshTodoPlan: async () => undefined,
        refreshPendingApprovals: async () => undefined,
        appRpc: null,
        runtime: {} as any,
        executeTurn: async () => undefined
    } as unknown as AgentConsoleTurnStreamHost;
}

function newStreamState(): AgentConsoleTurnStreamState {
    // Built as a variable (not a fresh literal) so this spec compiles against the
    // pre-fix shape as well, which keeps the regression red rather than a type error.
    const state = { streamMessageText: '', sealedNarrationCount: 0 };
    return state as AgentConsoleTurnStreamState;
}

/** Rows produced by streamed model text (tool/event rows carry metadata.uiKind). */
function textRows(host: AgentConsoleTurnStreamHost): string[] {
    return host.state.messages
        .filter(item => item.role === 'assistant' && !item.metadata?.uiKind)
        .map(item => String(item.content || ''));
}

function toolRows(host: AgentConsoleTurnStreamHost): AgentMessage[] {
    return host.state.messages.filter(item => item.metadata?.uiKind === 'event');
}

function toolCall(toolCallId: string, content: string): any {
    return { type: 'tool_call', toolCallId, toolName: 'inspect_directory', content };
}

/** Mirrors AgentConsoleTurnInputController: one assistant row per turn. */
function startTurn(host: AgentConsoleTurnStreamHost): AgentMessage {
    const assistantMessage: AgentMessage = {
        id: 'assistant-1',
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        metadata: { streaming: true }
    };
    host.state.setMessages([
        { id: 'user-1', role: 'user', content: 'Build the exam system.', createdAt: Date.now() },
        assistantMessage
    ]);
    return assistantMessage;
}

@Suite('turn stream narration boundaries')
export class TurnStreamNarrationTest {

    @Test('keeps a single-round answer in one row (unchanged behaviour)')
    singleRound() {
        const host = createFakeHost();
        const state = newStreamState();
        const assistantMessage = startTurn(host);

        consumeStreamChunkView(host, state, { type: 'text', content: 'Hello.' }, assistantMessage);
        consumeStreamChunkView(host, state, { type: 'done', message: { content: 'Hello.' } }, assistantMessage);

        expect(textRows(host)).toEqual(['Hello.']);
        expect(toolRows(host).length).toBe(0);
        expect(host.state.messages[host.state.messages.length - 1].content).toBe('Hello.');
    }

    @Test('coalesces rapid text chunks into one row update per flush')
    async coalescesStreamingTextChunks() {
        const host = createFakeHost();
        const state = newStreamState();
        state.turnSessionId = host.state.sessionId;
        let writes = 0;
        const original = host.state.setMessages.bind(host.state);
        (host.state as any).setMessages = (next: AgentMessage[], ...rest: any[]) => {
            writes += 1;
            original(next, ...rest);
        };
        const assistant = startTurn(host);
        // The fake host stores the row object directly; copy it so a flush has
        // to replace a stale row (the real state stores copied snapshots).
        const rowIndex = host.state.messages.findIndex(item => item.id === assistant.id);
        host.state.messages[rowIndex] = { ...host.state.messages[rowIndex], content: '', metadata: { streaming: true } };
        const baseline = writes;

        consumeStreamChunkView(host, state, { type: 'text', content: 'a' }, assistant);
        consumeStreamChunkView(host, state, { type: 'text', content: 'b' }, assistant);
        consumeStreamChunkView(host, state, { type: 'text', content: 'c' }, assistant);
        expect(writes - baseline).toEqual(0);

        forceStreamingAssistantMessageFlush(host, state);
        expect(writes - baseline).toEqual(1);
        expect(String(assistant.content || '')).toEqual('abc');
        expect(textRows(host).some(row => row.includes('abc'))).toEqual(true);

        await new Promise(resolve => setTimeout(resolve, 80));
        expect(writes - baseline).toEqual(1);
    }

    @Test('a pending flush is skipped while the turn tab is not active')
    async skipsPendingFlushAfterTabSwitch() {
        const host = createFakeHost();
        const state = newStreamState();
        state.turnSessionId = host.state.sessionId;
        const assistant = startTurn(host);
        const rowIndex = host.state.messages.findIndex(item => item.id === assistant.id);
        host.state.messages[rowIndex] = { ...host.state.messages[rowIndex], content: '', metadata: { streaming: true } };
        const before = host.state.messages.length;

        consumeStreamChunkView(host, state, { type: 'text', content: 'background text' }, assistant);
        (host.state as any).sessionId = 'another-session';
        forceStreamingAssistantMessageFlush(host, state);
        expect(host.state.messages.length).toEqual(before);

        (host.state as any).sessionId = state.turnSessionId;
        forceStreamingAssistantMessageFlush(host, state);
        expect(host.state.messages.some(item => String(item.content || '').includes('background text'))).toEqual(true);
    }

    @Test('clearing a stream cancels the pending coalesced flush')
    async clearingCancelsPendingFlush() {
        const host = createFakeHost();
        const state = newStreamState();
        state.turnSessionId = host.state.sessionId;
        let writes = 0;
        const original = host.state.setMessages.bind(host.state);
        (host.state as any).setMessages = (next: AgentMessage[], ...rest: any[]) => {
            writes += 1;
            original(next, ...rest);
        };
        const assistant = startTurn(host);
        const rowIndex = host.state.messages.findIndex(item => item.id === assistant.id);
        host.state.messages[rowIndex] = { ...host.state.messages[rowIndex], content: '', metadata: { streaming: true } };
        const baseline = writes;

        consumeStreamChunkView(host, state, { type: 'text', content: 'late text' }, assistant);
        clearStreamingMessageState(state);
        await new Promise(resolve => setTimeout(resolve, 80));
        expect(writes - baseline).toEqual(0);
    }

    @Test('separates interim narration from the final answer around a tool call')
    multiRound() {
        const host = createFakeHost();
        const state = newStreamState();
        const assistantMessage = startTurn(host);

        consumeStreamChunkView(host, state, { type: 'text', content: 'Let me inspect the project.' }, assistantMessage);
        consumeStreamChunkView(host, state, toolCall('tc-1', 'Inspect directory'), assistantMessage);
        consumeStreamChunkView(host, state, { type: 'text', content: 'Now I understand the layout.' }, assistantMessage);
        consumeStreamChunkView(host, state, { type: 'done', message: { content: 'Now I understand the layout.' } }, assistantMessage);

        // Interim narration and final answer must not share a row.
        expect(textRows(host)).toEqual(['Let me inspect the project.', 'Now I understand the layout.']);
        expect(toolRows(host).length).toBe(1);

        // The exact artifact seen in the real transcript.
        const fused = host.state.messages.find(item => String(item.content || '').includes('project.Now'));
        expect(fused).toBeUndefined();

        // Stream order: narration -> tool row -> final answer last.
        expect(host.state.messages[host.state.messages.length - 1].content).toBe('Now I understand the layout.');

        // Live narration is interim even before the step records `toolCalls` or
        // `finishReason`; otherwise it renders a premature worked/done footer.
        const narration = host.state.messages.find(item => item.content === 'Let me inspect the project.');
        expect(narration?.metadata?.preamble).toBe(true);
    }

    @Test('leaves no empty assistant row when a turn ends on a tool call')
    endsOnToolCall() {
        const host = createFakeHost();
        const state = newStreamState();
        const assistantMessage = startTurn(host);

        consumeStreamChunkView(host, state, { type: 'text', content: 'Checking the exam system.' }, assistantMessage);
        consumeStreamChunkView(host, state, toolCall('tc-1', 'Inspect directory'), assistantMessage);
        consumeStreamChunkView(host, state, { type: 'text', content: 'Also reading seed.ts.' }, assistantMessage);
        consumeStreamChunkView(host, state, toolCall('tc-2', 'Read seed.ts'), assistantMessage);
        consumeStreamChunkView(host, state, { type: 'done', message: { content: '' } }, assistantMessage);

        expect(textRows(host)).toEqual(['Checking the exam system.', 'Also reading seed.ts.']);
        expect(toolRows(host).length).toBe(2);
        // No empty bubble may survive the placeholder being fully sealed away.
        expect(host.state.messages.every(item => String(item.content || '').trim().length > 0)).toBe(true);
    }

    @Test('a background turn buffers text without touching the active tab')
    backgroundTurnDoesNotLeak() {
        const host = createFakeHost();
        const state = newStreamState();
        state.turnSessionId = 'session-background';
        const assistantMessage = startTurn(host);

        consumeStreamChunkView(host, state, { type: 'text', content: 'hidden narration' }, assistantMessage);
        consumeStreamChunkView(host, state, toolCall('tc-bg', 'Inspect directory'), assistantMessage);

        expect(textRows(host)).toEqual(['']);
        expect(toolRows(host)).toEqual([]);
        expect(state.streamMessageText).toEqual('hidden narration');

        // Event chunks (approval/tool rows) are buffered by session, too.
        (host.state as any).activeTurnSessionId = 'session-background';
        consumeStreamEventChunkView(host, {
            type: 'event',
            eventType: 'tool_call',
            toolCallId: 'tc-bg-2',
            content: 'background tool'
        });
        expect(toolRows(host)).toEqual([]);
    }

    @Test('reasoning row carries the model thought, not a canned phrase')
    reasoningRowCarriesThought() {
        const host = createFakeHost();
        const state = newStreamState();
        const assistantMessage = startTurn(host);

        consumeStreamChunkView(host, state, { type: 'reasoning', content: 'I should inspect ' }, assistantMessage);
        consumeStreamChunkView(host, state, { type: 'reasoning', content: 'the project layout first.' }, assistantMessage);

        const thoughts = toolRows(host).filter(row => row.metadata?.uiEventType === 'reasoning');
        expect(thoughts.length).toBe(1);
        expect(thoughts[0].content).toEqual('I should inspect the project layout first.');
        expect(String(thoughts[0].content)).not.toContain('Reasoning about implementation');

        // The main execution line shows the same real thought, not the constant.
        const mainline = projectAgentConsoleExecutionMainline(host.state.messages);
        const thought = mainline.find(item => item.metadata?.uiEventType === 'reasoning');
        expect(String(thought?.content)).toEqual('I should inspect the project layout first.');
    }

    @Test('each reasoning phase refreshes the thought row (no stale first line)')
    reasoningPhasesRefresh() {
        const host = createFakeHost();
        const state = newStreamState();
        const assistantMessage = startTurn(host);

        consumeStreamChunkView(host, state, { type: 'reasoning', content: 'First I check the schema.' }, assistantMessage);
        consumeStreamChunkView(host, state, toolCall('tc-1', 'Inspect directory'), assistantMessage);
        consumeStreamChunkView(host, state, { type: 'reasoning', content: 'Now I will read seed.ts.' }, assistantMessage);

        const thoughts = toolRows(host).filter(row => row.metadata?.uiEventType === 'reasoning');
        expect(thoughts.length).toBe(1);
        // A reasoning row that froze on the first phase would show the stale text.
        expect(thoughts[0].content).toEqual('Now I will read seed.ts.');
    }

    @Test('sealing a streamed turn stamps the real elapsed time')
    async completionStampsElapsed() {
        const host = createFakeHost();
        const state = newStreamState();
        const assistantMessage = startTurn(host);
        const realNow = Date.now;
        let now = realNow();
        Date.now = () => now;
        try {
            // `startTurn` also reads Date.now(); anchor the fake clock to the
            // message's createdAt so the 95ms stream delta is exact.
            now = Number(assistantMessage.createdAt);
            (host as any).runtime = {
                runStreamingTurn: async function* () {
                    yield { type: 'text', content: 'Done.' };
                    now += 95;
                    yield { type: 'done' };
                }
            };
            await runTurnStreamView(host, state, 'go', assistantMessage);
            expect(assistantMessage.metadata?.streaming).toEqual(false);
            expect(assistantMessage.metadata?.durationMs).toEqual(95);
            expect(Number.isFinite(assistantMessage.metadata?.completedAt)).toEqual(true);
        } finally {
            Date.now = realNow;
        }
    }

    @Test('long reasoning keeps the full thought in the row and a bounded main line')
    reasoningKeepsDetail() {
        const host = createFakeHost();
        const state = newStreamState();
        const assistantMessage = startTurn(host);

        const long = `Inspecting the parser. ${'detail '.repeat(200)}`;
        consumeStreamChunkView(host, state, { type: 'reasoning', content: long }, assistantMessage);

        const row = host.state.messages.find(item => item.metadata?.uiEventType === 'reasoning');
        // The inspector can reach the whole thought, not a canned sentence.
        expect(String(row?.content)).toContain('detail detail');
    }

    @Test('reasoning row shows the real thought and settles when the turn ends')
    async reasoningSettlesOnTurnEnd() {
        const host = createFakeHost();
        const state = newStreamState();
        const assistantMessage = startTurn(host);
        // In-process TUI path: chunks come from the runtime and the final `done`
        // chunk carries no message.
        (host as any).runtime = {
            runStreamingTurn: async function* () {
                yield { type: 'reasoning', content: 'Inspecting the parser. ' };
                yield { type: 'reasoning', content: 'detail '.repeat(200) };
                yield toolCall('tc-1', 'Inspect directory');
                yield { type: 'reasoning', content: 'Now summarising what I found.' };
                yield { type: 'text', content: 'Here is the answer.' };
                yield { type: 'done' };
            }
        };

        await runTurnStreamView(host, state, 'Explain the parser.', assistantMessage);

        const row = host.state.messages.find(item => item.metadata?.uiEventType === 'reasoning');
        // A finished turn must not leave the thought row looking active.
        expect(row?.metadata?.status).toEqual('success');
        // Settling keeps the whole turn's reasoning for the inspector.
        expect(String(row?.content)).toContain('detail detail');

        // The row keeps the full turn reasoning; the Thought template is what
        // collapses it to one scannable line in the transcript.
        const projected = projectAgentConsoleExecutionMainline(host.state.messages);
        const projectedThought = projected.find(item => item.metadata?.uiEventType === 'reasoning')!;
        expect(String(projectedThought.content)).toContain('detail detail');
        expect(String(projectedThought.content)).toContain('Now summarising');
        expect(presentAgentConsoleSessionContent(projectedThought).summary).toContain('Inspecting the parser.');
    }
}
