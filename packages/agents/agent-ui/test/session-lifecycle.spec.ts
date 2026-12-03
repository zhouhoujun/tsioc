import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentConsoleComponent, AgentConsoleEventBridge, AgentConsoleSessionService, AgentConsoleSessionState } from '../src';
import { InMemoryCommandExecutionControl, paginateSessionMessages } from '@tsdi/agent';

class RuntimeStub {
    messages: any[] = [];

    async runTurn(sessionId: string, input: string): Promise<any> {
        this.messages = [
            { id: '1', role: 'user', content: input, createdAt: 1 },
            { id: '2', role: 'assistant', content: `Echo: ${input}`, createdAt: 2 }
        ] as any;
        return { sessionId, message: this.messages[1] };
    }

    async getMessages(): Promise<any[]> {
        return this.messages;
    }
}

class SchedulerStub {
    async schedule(task: any): Promise<any> {
        return task;
    }

    getTasks(): any[] {
        return [];
    }
}

class FakeAppRpc {
    calls: Array<{ method: string; params?: any }> = [];
    sessions: any[] = [
        { id: 'active-1', title: 'Active session', pinned: false, archived: false, messageCount: 3 },
        { id: 'archived-1', title: 'Archived session', pinned: false, archived: true, messageCount: 5 }
    ];
    messagePages?: Record<string, { messages: any[]; nextCursor?: string; hasMore: boolean }>;

    async request(method: string, params?: any): Promise<any> {
        this.calls.push({ method, params });
        switch (method) {
            case 'session.list': {
                const includeArchived = params?.includeArchived === true;
                return this.sessions.filter(item => includeArchived || !item.archived);
            }
            case 'session.set_archived': {
                const target = this.sessions.find(item => item.id === params?.sessionId);
                if (target) target.archived = !!params?.archived;
                return { updated: true, sessionId: params?.sessionId, archived: !!params?.archived };
            }
            case 'session.fork': {
                const sessionId = `fork-${Date.now().toString(36)}`;
                this.sessions.push({ id: sessionId, title: 'Forked', pinned: false, archived: false, messageCount: 1 });
                return { sessionId, sourceSessionId: params?.sessionId };
            }
            case 'session.messages':
                if (this.messagePages) {
                    const key = params?.before && params?.cursor ? params.cursor : 'tail';
                    return this.messagePages[key] || { messages: [], hasMore: false };
                }
                return { messages: [], sections: [], nextCursor: undefined, hasMore: false };
            case 'tools.list':
                return [];
            default:
                return {};
        }
    }
}

function createLifecycleConsole(): {
    state: AgentConsoleSessionState;
    component: AgentConsoleComponent;
    rpc: FakeAppRpc;
} {
    const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
    state.configure({ sessionId: 'active-1' } as any);
    const runtime = new RuntimeStub() as any;
    const rpc = new FakeAppRpc();
    const sessionService = new AgentConsoleSessionService(rpc as any, null);
    const bridge = new AgentConsoleEventBridge(state, runtime, null, rpc as any, null);
    const component = new AgentConsoleComponent(
        state,
        runtime,
        new SchedulerStub() as any,
        bridge,
        { ui: { title: 'Console' } } as any,
        null,
        rpc as any,
        sessionService
    );
    return { state, component, rpc };
}

@Suite('session lifecycle commands (P124)')
export class SessionLifecycleCommandTest {
    @Test('workbench is isolated and restored through session navigation')
    async workbenchTabs() {
        const { component, state } = createLifecycleConsole();
        await (component as any).handleCommand('/home');
        component.workbench.searchChanged('active');
        await (component as any).openSession('other');
        expect(state.sessionId).toBe('other');
        expect(component.workbench.visible).toBe(false);
        expect(component.workbench.query).toBe('');
        await (component as any).handleCommand('/home');
        component.workbench.searchChanged('other');
        await (component as any).openSession('active-1');
        expect(component.workbench.visible).toBe(true);
        expect(component.workbench.query).toBe('active');
        await (component as any).openSession('other');
        expect(component.workbench.query).toBe('other');
        expect(component.workbench.visible).toBe(true);
    }


    @Test('a cancelled turn clears the turn clock so the next turn restarts at zero')
    cancelledTurnResetsTurnClock() {
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        state.setStatus('running');
        expect(state.turnStartedAt).toBeGreaterThan(0);

        // Cancelling ends the turn: the clock must clear, otherwise the next
        // turn's "Working (Ns)" resumes the cancelled turn's elapsed time.
        state.setStatus('cancelled');
        expect(state.turnStartedAt).toEqual(0);

        state.setStatus('running');
        expect(state.turnStartedAt).toBeGreaterThan(0);
    }

    @Test('restoring a paged session loads the newest page and prepends older pages on demand')
    async restoringPagedSessionLoadsNewestPageThenPrepends() {
        const { component, rpc, state } = createLifecycleConsole();
        rpc.messagePages = {
            tail: {
                messages: [
                    { id: 'm3', role: 'user', content: 'third', createdAt: 3 },
                    { id: 'm4', role: 'assistant', content: 'fourth', createdAt: 4 }
                ],
                nextCursor: 'm4',
                hasMore: true
            },
            m3: {
                messages: [
                    { id: 'm1', role: 'user', content: 'first', createdAt: 1 },
                    { id: 'm2', role: 'assistant', content: 'second', createdAt: 2 }
                ],
                nextCursor: 'm2',
                hasMore: false
            }
        };

        const page = await (component as any).loadSessionPage('active-1');

        // Opening a session never walks the entire transcript before the first
        // frame; only the newest page is fetched.
        expect(page.messages.map((message: any) => message.id)).toEqual(['m3', 'm4']);
        expect(page.nextCursor).toEqual('m3');
        expect(page.hasMore).toEqual(true);
        expect(rpc.calls.filter(call => call.method === 'session.messages').map(call => call.params)).toEqual([
            { sessionId: 'active-1', limit: 50 }
        ]);

        state.setMessages(page.messages as any);
        state.messagesPageCursor = page.nextCursor || '';
        state.messagesHasMore = page.hasMore;
        (component as any).onTerminalViewportTop();
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(state.messages.map((message: any) => message.id)).toEqual(['m1', 'm2', 'm3', 'm4']);
        expect(rpc.calls.filter(call => call.method === 'session.messages').map(call => call.params)).toEqual([
            { sessionId: 'active-1', limit: 50 },
            { sessionId: 'active-1', cursor: 'm3', before: true, limit: 50 }
        ]);
    }

    @Test('the in-process console pages through SessionStore instead of loading everything')
    async inProcessConsolePagesThroughSessionStore() {
        const all = [1, 2, 3, 4].map(index => ({
            id: `m${index}`,
            role: index % 2 ? 'user' : 'assistant',
            content: `msg-${index}`,
            createdAt: index
        }));
        let getCalls = 0;
        const pageOptions: any[] = [];
        const store = {
            get: async () => { getCalls += 1; return { messages: all }; },
            listMessagesPage: async (_sessionId: string, options: any) => {
                pageOptions.push(options);
                return paginateSessionMessages(all as any, options);
            },
            listSections: async () => [{ id: 'section-1', label: 'Section' }]
        };
        const service = new AgentConsoleSessionService(null, store as any, null);

        const tail = await service.loadMessagesPage('s1', undefined, { limit: 2 });
        expect(getCalls).toEqual(0);
        expect(tail.messages.map(message => message.id)).toEqual(['m3', 'm4']);
        expect(tail.hasMore).toEqual(true);
        expect(tail.sections?.map(section => section.id)).toEqual(['section-1']);

        const older = await service.loadMessagesPage('s1', undefined, { cursor: 'm3', before: true, limit: 2 });
        expect(older.messages.map(message => message.id)).toEqual(['m1', 'm2']);
        expect(older.hasMore).toEqual(false);
        expect(pageOptions).toEqual([{ limit: 2 }, { cursor: 'm3', before: true, limit: 2 }]);
    }

    @Test('the in-process console pages the store even when a runtime is injected')
    async inProcessConsolePrefersThePagedStoreOverTheRuntime() {
        const all = [1, 2, 3, 4].map(index => ({
            id: `m${index}`,
            role: 'assistant',
            content: `msg-${index}`,
            createdAt: index
        }));
        const calls: string[] = [];
        const store = {
            get: async () => { calls.push('store.get'); return { messages: all }; },
            listMessagesPage: async (_sessionId: string, options: any) => {
                calls.push(`page:${JSON.stringify(options)}`);
                return paginateSessionMessages(all as any, options);
            },
            listSections: async () => [{ id: 'section-1', label: 'Section' }]
        };
        const runtime = {
            getMessages: async () => { calls.push('runtime.getMessages'); return all; },
            getSessionGoal: async () => ({ goal: 'paged' })
        };
        const service = new AgentConsoleSessionService(null, store as any, runtime as any);

        const page = await service.loadMessagesPage('s1', undefined, { limit: 2 });
        expect(calls).toEqual(['page:{"limit":2}']);
        expect(page.messages.map(message => message.id)).toEqual(['m3', 'm4']);
        expect(page.hasMore).toEqual(true);
        expect(page.sections?.map(section => section.id)).toEqual(['section-1']);
        expect(page.goalSummary).toEqual({ goal: 'paged' });
    }

    @Test('listing and opening sessions use lightweight facts instead of every transcript')
    async sessionListAndOpenUseLightweightFacts() {
        const facts = [
            {
                sessionId: 's1',
                messageCount: 2000,
                sectionMessageCounts: { 'section-1': 2000 },
                sections: [{ id: 'section-1', label: 'Section', createdAt: 1 }],
                workspace: '/work',
                createdAt: 1,
                updatedAt: 2
            },
            {
                sessionId: 's2',
                messageCount: 1,
                workspace: '/work',
                createdAt: 2,
                updatedAt: 1
            }
        ];
        const calls: string[] = [];
        const store = {
            get: async () => { calls.push('get'); throw new Error('listing must not load transcripts'); },
            listSessionIds: async () => ['s1', 's2'],
            listSessionFacts: async (ids?: readonly string[]) => {
                calls.push(`facts:${ids ? ids.join(',') : '*'}`);
                return ids ? facts.filter(fact => ids.includes(fact.sessionId)) : facts;
            }
        };
        const service = new AgentConsoleSessionService(null, store as any, null);

        const sessions = await service.listSessions('s1');
        expect(sessions.map(session => session.id)).toEqual(['s1', 's2']);
        expect(sessions[0].messageCount).toEqual(2000);
        expect(sessions[0].sections).toEqual([{ id: 'section-1', label: 'Section', messageCount: 2000 }]);

        const opened = await service.ensureSession('s1');
        expect(opened.id).toEqual('s1');
        expect(opened.workspace).toEqual('/work');
        expect(opened.messageCount).toEqual(2000);
        expect(calls).toEqual(['facts:s1,s2', 'facts:s1']);
    }

    @Test('/resume lists archived sessions and resumes a selection')
    async resumeIncludesArchived() {
        const { state, component, rpc } = createLifecycleConsole();

        const pending = (component as any).handleCommand('/resume');

        const listCall = rpc.calls.find(call => call.method === 'session.list');
        expect(listCall?.params).toEqual({ includeArchived: true });
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(state.selectMenu?.options.length).toEqual(2);
        expect(state.selectMenu?.options.some(option => option.label.includes('archived'))).toEqual(true);

        await state.selectMenuAction?.('active-1');
        const result = await pending;
        expect(result).toEqual(true);
    }

    @Test('/resume with no sessions shows a notice')
    async resumeWithNoSessions() {
        const { state, component, rpc } = createLifecycleConsole();
        rpc.sessions = [];

        await (component as any).handleCommand('/resume');

        expect(state.notice).toContain('No sessions available.');
    }

    @Test('/archive sets the archived flag and refreshes the session list')
    async archiveCurrentSession() {
        const { state, component, rpc } = createLifecycleConsole();

        const result = await (component as any).handleCommand('/archive');

        expect(result).toEqual(true);
        const archiveCall = rpc.calls.find(call => call.method === 'session.set_archived');
        expect(archiveCall?.params).toEqual({ sessionId: 'active-1', archived: true });
        expect(state.notice).toContain('Archived session active-1');
    }

    @Test('/fork forks the current session and opens the branch')
    async forkCurrentSession() {
        const { state, component, rpc } = createLifecycleConsole();
        state.setNotice('');

        const result = await (component as any).handleCommand('/fork');

        expect(result).toEqual(true);
        const forkCall = rpc.calls.find(call => call.method === 'session.fork');
        expect(forkCall?.params).toEqual({ sessionId: 'active-1' });
        expect(state.notice).toContain('Forked session fork-');
    }

    @Test('/fork with a message id forwards it to the RPC')
    async forkWithMessageId() {
        const { component, rpc } = createLifecycleConsole();

        await (component as any).handleCommand('/fork msg-42');

        const forkCall = rpc.calls.find(call => call.method === 'session.fork');
        expect(forkCall?.params).toEqual({ sessionId: 'active-1', messageId: 'msg-42' });
    }

    @Test('/side opens a temporary fork and labels it as side session')
    async sideOpensTemporaryFork() {
        const { state, component, rpc } = createLifecycleConsole();

        const result = await (component as any).handleCommand('/side');

        expect(result).toEqual(true);
        const forkCall = rpc.calls.find(call => call.method === 'session.fork');
        expect(forkCall).toBeTruthy();
        expect(state.notice).toContain('Opened side session fork-');
    }

    @Test('/archive with no current session shows a notice')
    async archiveWithNoSession() {
        const { state, component } = createLifecycleConsole();
        state.sessionId = '';

        await (component as any).handleCommand('/archive');

        expect(state.notice).toContain('No current session to archive.');
    }

    @Test('resume/archive/fork are registered in command hints')
    async commandsRegisteredInHints() {
        const { state } = createLifecycleConsole();
        expect(state.commandHints).toContain('/resume');
        expect(state.commandHints).toContain('/archive');
        expect(state.commandHints).toContain('/fork');
        expect(state.commandHints).toContain('/side');
    }
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

@Suite('timeline event duration derivation')
export class TimelineEventDurationTest {

    @Test('terminal upsert derives duration from the running row start time')
    async terminalUpsertDerivesDuration() {
        const { state } = createLifecycleConsole();
        const key = 'tool-1';
        state.upsertUiEventMessage(key, 'Invoked', {
            eventType: 'tool_call',
            label: 'tool',
            status: 'running',
            toolCallId: 'tc-1',
            source: 'local'
        });
        // Wait well past the 1ms timer resolution: a 5ms wait can elapse in 4ms
        // under load (timers may fire marginally early), which made this a flaky
        // assertion rather than a real duration regression.
        await sleep(20);
        state.upsertUiEventMessage(key, 'Completed', {
            eventType: 'tool_completed',
            label: 'tool',
            status: 'success',
            toolCallId: 'tc-1',
            source: 'local'
        });

        const rows = state.messages.filter(message => message.metadata?.uiKind === 'event');
        expect(rows.length).toEqual(1);
        expect(rows[0].metadata?.status).toEqual('success');
        expect(typeof rows[0].metadata?.durationMs).toEqual('number');
        expect(rows[0].metadata?.durationMs).toBeGreaterThanOrEqual(10);
    }

    @Test('repeated terminal upserts keep the first derived duration')
    async repeatedTerminalUpsertsKeepDuration() {
        const { state } = createLifecycleConsole();
        const key = 'bg-1';
        state.upsertUiEventMessage(key, 'Running', {
            eventType: 'bg',
            label: 'task',
            status: 'running',
            receiptId: 'r-1',
            source: 'local'
        });
        await sleep(5);
        state.upsertUiEventMessage(key, 'Done', {
            eventType: 'bg',
            label: 'task',
            status: 'success',
            receiptId: 'r-1',
            source: 'local'
        });
        const first = state.messages.find(message => message.metadata?.uiEventKey === key);
        expect(typeof first?.metadata?.durationMs).toEqual('number');
        const firstDuration = first?.metadata?.durationMs;

        await sleep(10);
        state.upsertUiEventMessage(key, 'Done again', {
            eventType: 'bg',
            label: 'task',
            status: 'success',
            receiptId: 'r-1',
            source: 'local'
        });
        const second = state.messages.find(message => message.metadata?.uiEventKey === key);
        expect(second?.metadata?.durationMs).toEqual(firstDuration);
    }

    @Test('explicit receipt duration is preserved over derivation')
    async explicitDurationPreserved() {
        const { state } = createLifecycleConsole();
        const key = 'tool-explicit';
        state.upsertUiEventMessage(key, 'Invoked', {
            eventType: 'tool_call',
            label: 'tool',
            status: 'running',
            toolCallId: 'tc-9',
            source: 'local'
        });
        state.upsertUiEventMessage(key, 'Completed', {
            eventType: 'tool_completed',
            label: 'tool',
            status: 'success',
            durationMs: 1234,
            toolCallId: 'tc-9',
            source: 'local'
        });
        const row = state.messages.find(message => message.metadata?.uiEventKey === key);
        expect(row?.metadata?.durationMs).toEqual(1234);
    }

    @Test('re-running after a terminal row is rejected and does not clear duration')
    async rerunAfterTerminalRejected() {
        const { state } = createLifecycleConsole();
        const key = 'tool-2';
        state.upsertUiEventMessage(key, 'Invoked', {
            eventType: 'tool_call',
            label: 'tool',
            status: 'running',
            toolCallId: 'tc-2',
            source: 'local'
        });
        await sleep(5);
        state.upsertUiEventMessage(key, 'Completed', {
            eventType: 'tool_completed',
            label: 'tool',
            status: 'success',
            toolCallId: 'tc-2',
            source: 'local'
        });
        state.upsertUiEventMessage(key, 'Rerunning', {
            eventType: 'tool_call',
            label: 'tool',
            status: 'running',
            toolCallId: 'tc-2',
            source: 'local'
        });
        const row = state.messages.find(message => message.metadata?.uiEventKey === key);
        expect(row?.metadata?.status).toEqual('success');
        expect(typeof row?.metadata?.durationMs).toEqual('number');
    }
}
