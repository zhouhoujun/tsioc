import expect = require('expect');
import { After, AfterEach, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { TuiRenderer, TuiTerminalSurface, TuiTemplateModule } from '@tsdi/components/console';
import { AgentModule } from '@tsdi/agent';
import { AgentConsoleComponent, AgentUiModule } from '../src';
import { AgentConsoleSessionUiState } from '../src/AgentConsoleSessionUiState';
import { ansiScreenLines, createAnsiScreenBuffer, feedAnsiScreen } from './ansi-screen';

async function settle(times = 96): Promise<void> {
    for (let index = 0; index < times; index++) {
        await Promise.resolve();
    }
}

const plain = (line: string): string => String(line || '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');

function messages(prefix: string, count: number): any[] {
    return Array.from({ length: count }, (_value, index) => ({
        id: `${prefix}${index}`,
        role: index % 2 === 0 ? 'user' : 'assistant',
        content: `${prefix} message ${index}`,
        createdAt: index
    }));
}

interface SessionHarness {
    ref: ComponentRef<AgentConsoleComponent>;
    instance: any;
    state: any;
    surface: TuiTerminalSurface;
    buffer: ReturnType<typeof createAnsiScreenBuffer>;
    screen(): string[];
}

/**
 * Session tabs are independent sessions of the current project. Switching a tab
 * must never show the previous tab's transcript (even while the next page is
 * still loading), must land on that session's latest message, and must not carry
 * over scroll position, new-message counters or composer drafts.
 */
@Suite('Agent console session tab isolation')
export class AgentConsoleSessionTabIsolationTest {
    ctx!: ApplicationContext;
    private harnessRefs: Array<ComponentRef<AgentConsoleComponent>> = [];

    @Before()
    async init() {
        this.ctx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
    }

    @AfterEach()
    async disposeHarness() {
        const refs = this.harnessRefs;
        this.harnessRefs = [];
        for (const ref of refs) {
            await ref.destroy();
        }
    }

    @After()
    async clean() {
        await this.ctx.close();
    }

    protected async createHarness(service: Record<string, any>): Promise<SessionHarness> {
        const ref = this.ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: this.ctx });
        this.harnessRefs.push(ref);
        await ref.render();
        const instance: any = ref.instance;
        const state: any = instance.sessionState;
        (instance as any).sessionService = new Proxy({}, {
            get: (_target, prop: string) => service[prop] || (async () => [])
        });
        state.sessionTabsAction = {
            select: (id: string) => void instance.openSession(id),
            create: () => void instance.openSession(),
            close: () => undefined
        };
        state.setSessions([
            { id: 'session-a', current: true, title: 'Alpha', workspace: '/work' },
            { id: 'session-b', current: false, title: 'Beta', workspace: '/work' }
        ]);
        state.setOpenSessionIds(['session-a', 'session-b']);
        state.configure({ sessionId: 'session-a' });
        await settle();

        const buffer = createAnsiScreenBuffer(24, 90);
        const surface = new TuiTerminalSurface({
            renderer: this.ctx.get(TuiRenderer),
            root: ref.elementRef.nativeElement,
            width: 90,
            height: 24,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write: (value: string) => feedAnsiScreen(buffer, value) }
        });
        // Bind the manually created surface to the component so per-tab scroll
        // save/restore uses the same viewport the assertions inspect.
        (instance as any).surfaceAccessor = {
            getViewportScrollOffset: () => surface.viewportScrollOffset,
            isViewportFollowing: () => surface.viewportFollowing,
            scrollViewport: (delta: number) => surface.scrollViewport(delta),
            scrollViewportToRow: (row: number) => surface.scrollViewportToRow(row),
            scrollViewportToOffset: (offset: number) => surface.scrollViewportToOffset(offset),
            queueViewportOffset: (offset: number) => surface.queueViewportOffset(offset),
            scrollViewportToEdge: (edge: 'start' | 'end') => surface.scrollViewportToEdge(edge),
            invalidateRenderCache: () => surface.invalidateRenderCache(),
            getLastRenderedLines: () => surface.lastRenderedLines,
            getRenderedFrameRevision: () => surface.renderedFrameRevision,
            paintCachedFrame: (lines: string[]) => surface.paintCachedFrame(lines),
            getTerminalSize: () => ({ columns: 90, rows: 24 })
        };
        return {
            ref, instance, state, surface, buffer,
            screen: () => ansiScreenLines(buffer).map(plain)
        };
    }

    protected baseService(pages: Record<string, any[]>): Record<string, any> {
        return {
            ensureSession: async (sessionId?: string) => ({
                id: sessionId || 'session-a',
                archived: false,
                workspace: '/work',
                lastActiveAt: 1
            }),
            loadMessagesPage: async (sessionId: string) => ({
                messages: pages[sessionId] || [],
                hasMore: false
            }),
            listProjectSessions: async () => [],
            listSessions: async () => [
                { id: 'session-a', title: 'Alpha', workspace: '/work', updatedAt: 2 },
                { id: 'session-b', title: 'Beta', workspace: '/work', updatedAt: 1 }
            ]
        };
    }

    @Test('workbench selection switches the reactive session without caching the workbench frame')
    async workbenchSelectionAndFrame() {
        const harness = await this.createHarness(this.baseService({ 'session-a': messages('alpha', 2), 'session-b': messages('beta', 2) }));
        const { instance, state, surface } = harness;
        const painted: string[][] = [];
        try {
            const accessor = (instance as any).surfaceAccessor;
            const paint = accessor.paintCachedFrame;
            accessor.paintCachedFrame = (lines: string[]) => { painted.push(lines); return paint(lines); };
            state.setMessages(messages('alpha', 2));
            surface.render();
            await instance.handleCommand('/home');
            await settle();
            surface.render();
            await instance.workbench.open('session-b');
            expect(state.sessionId).toBe('session-b');
            expect((instance as any).sessionUiState.paneStore.snapshot('session-a').renderedLines).toBeUndefined();
            await settle();
            surface.render();
            await instance.openSession('session-a');
            await settle();
            expect(state.sessionId).toBe('session-a');
            const savedB = (instance as any).sessionUiState.paneStore.snapshot('session-b').renderedLines;
            expect(savedB?.length).toBeGreaterThan(0);
            await instance.openSession('session-b');
            expect(painted.length).toBeGreaterThan(0);
            expect(painted.some(lines => lines.join('\n').includes('All projects'))).toBe(false);
        } finally { surface.destroy(); }
    }

    @Test('switching tabs is allowed while another turn is running')
    async switchDuringRunningTurn() {
        const harness = await this.createHarness(this.baseService({
            'session-a': [],
            'session-b': []
        }));
        const { instance, state } = harness;
        try {
            state.setStatus('running');
            state.activeTurnSessionId = 'session-a';
            (instance as any).turnRuntime.setRun('session-a', Promise.resolve());
            await (instance as any).openSession('session-b');
            await settle();
            // The old tab's turn keeps running; the switch must not wait or
            // show the busy notice.
            expect(state.sessionId).toEqual('session-b');
            expect(state.notice || '').not.toContain('Wait for the current turn');
            expect(state.status).toEqual('idle');
            // The other tab is idle, so it can start its own turn in parallel.
            expect((instance as any).isTurnInProgress()).toEqual(false);

            await (instance as any).openSession('session-a');
            await settle();
            expect(state.sessionId).toEqual('session-a');
            expect(state.status).toEqual('running');
            expect((instance as any).isTurnInProgress()).toEqual(true);
        } finally {
            state.activeTurnSessionId = '';
            (instance as any).turnRuntime.setRun('session-a', null);
            state.setStatus('idle');
            harness.surface.destroy();
            (instance as any).sessionUiState.forget('session-a');
            (instance as any).sessionUiState.forget('session-b');
        }
    }

    @Test('a returning tab paints its cached view while the refresh is in flight')
    async returningTabPaintsCachedViewImmediately() {
        const aMessages = messages('alpha', 24);
        const bMessages = messages('beta', 18);
        let releaseA: (page: any) => void = () => undefined;
        let aLoads = 0;
        const harness = await this.createHarness({
            ...this.baseService({ 'session-b': bMessages }),
            loadMessagesPage: (sessionId: string) => {
                if (sessionId === 'session-a') {
                    aLoads += 1;
                    if (aLoads > 1) {
                        return new Promise(resolve => { releaseA = page => resolve(page); });
                    }
                    return Promise.resolve({ messages: aMessages, hasMore: false });
                }
                return Promise.resolve({ messages: bMessages, hasMore: false });
            }
        });
        try {
            await harness.instance.openSession('session-a');
            await settle();
            harness.surface.render();
            expect(harness.state.messages.length).toEqual(aMessages.length);

            await harness.instance.openSession('session-b');
            await settle();
            harness.surface.render();
            expect(harness.state.messages.every((m: any) => String(m.id).startsWith('beta'))).toEqual(true);

            const switching = harness.instance.openSession('session-a');
            for (let index = 0; index < 32 && aLoads < 2; index++) {
                await Promise.resolve();
            }
            // Hide/show: the cached transcript is painted before the page
            // request resolves, instead of blanking the tab while loading.
            expect(harness.state.messages.length).toEqual(aMessages.length);
            expect(harness.state.messages.every((m: any) => String(m.id).startsWith('alpha'))).toEqual(true);
            harness.surface.render();
            expect(harness.screen().some(line => line.includes('alpha message'))).toEqual(true);

            releaseA({ messages: aMessages, hasMore: false });
            await switching;
            await settle();
            expect(harness.state.messages.length).toEqual(aMessages.length);
        } finally {
            harness.surface.destroy();
        }
    }

    @Test('each visited tab owns a pane record with its own snapshot')
    async paneStoreTracksVisitedTabs() {
        const harness = await this.createHarness(this.baseService({
            'session-a': messages('alpha', 6),
            'session-b': messages('beta', 6)
        }));
        const { instance, state } = harness;
        try {
            await instance.openSession('session-a');
            await settle();
            harness.surface.render();
            state.setInput('draft alpha', 11);

            await instance.openSession('session-b');
            await settle();

            const panes = instance.sessionUiState.paneStore;
            expect(panes.activeId).toEqual('session-b');
            // The startup session (created before the first open) also owns a
            // pane record; assert the visited tabs are present.
            expect(panes.list().map((pane: any) => pane.id)).toEqual(expect.arrayContaining(['session-a', 'session-b']));
            expect(panes.snapshot('session-a')?.input).toEqual('draft alpha');
            expect(panes.get('session-a')?.version).toBeGreaterThan(0);
        } finally {
            harness.surface.destroy();
            (instance as any).sessionUiState.forget('session-a');
            (instance as any).sessionUiState.forget('session-b');
        }
    }

    @Test('each tab keeps its own inline expanded messages')
    async eachTabKeepsItsOwnExpansions() {
        const aMessages = messages('alpha', 6);
        const bMessages = messages('beta', 6);
        const harness = await this.createHarness(this.baseService({
            'session-a': aMessages,
            'session-b': bMessages
        }));
        const { instance, state } = harness;
        try {
            await instance.openSession('session-a');
            await settle();
            harness.surface.render();
            state.setMessages(aMessages as any);
            state.setMessageExpanded('alpha0', true);
            expect(state.isMessageExpanded('alpha0')).toEqual(true);

            await instance.openSession('session-b');
            await settle();
            expect(state.isMessageExpanded('alpha0')).toEqual(false);
            state.setMessageExpanded('beta1', true);

            await instance.openSession('session-a');
            await settle();
            expect(state.isMessageExpanded('alpha0')).toEqual(true);
            expect(state.isMessageExpanded('beta1')).toEqual(false);
        } finally {
            harness.surface.destroy();
            (instance as any).sessionUiState.forget('session-a');
            (instance as any).sessionUiState.forget('session-b');
        }
    }

    @Test('a returning tab restores its own composer draft')
    async returningTabRestoresComposerDraft() {
        const harness = await this.createHarness(this.baseService({
            'session-a': [],
            'session-b': []
        }));
        const { instance, state } = harness;
        try {
            state.setInput('draft-a', 7);
            await (instance as any).openSession('session-b');
            await settle();
            harness.surface.render();
            expect(state.input).toEqual('');
            expect(harness.screen().some(line => line.includes('draft-a'))).toEqual(false);

            state.setInput('draft-b', 7);
            await (instance as any).openSession('session-a');
            await settle();
            harness.surface.render();
            expect(state.input).toEqual('draft-a');
            expect(state.inputCursor).toEqual(7);
            // The restored draft must be painted, not only stored in state.
            expect(harness.screen().some(line => line.includes('draft-a'))).toEqual(true);

            await (instance as any).openSession('session-b');
            await settle();
            harness.surface.render();
            expect(state.input).toEqual('draft-b');
            expect(state.inputCursor).toEqual(7);
            expect(harness.screen().some(line => line.includes('draft-b'))).toEqual(true);
        } finally {
            harness.surface.destroy();
            (instance as any).sessionUiState.forget('session-a');
            (instance as any).sessionUiState.forget('session-b');
            state.setInput('', 0);
        }
    }

    @Test('a returning tab queues its saved scroll row before the restore frame ends')
    async returningTabRestoresInsideRenderTransaction() {
        const events: string[] = [];
        const state: any = {
            sessionId: 'session-a',
            messages: [],
            input: '',
            inputCursor: 0,
            pendingAttachments: [],
            selectedMessageId: '',
            messagesFocused: false,
            messageDetailOpen: false,
            messageDetailScroll: 0,
            messagesNewCount: 0,
            transcriptFollowing: true,
            setInput(value: string, cursor: number) { this.input = value; this.inputCursor = cursor; },
            setPendingAttachments(value: any[]) { this.pendingAttachments = value; },
            setMessagesFocused(value: boolean) { this.messagesFocused = value; },
            openMessageDetail() { this.messageDetailOpen = true; },
            syncTranscriptFollowing() { this.transcriptFollowing = false; }
        };
        const ui = new AgentConsoleSessionUiState(() => ({
            state,
            surfaceAccessor: {
                getViewportScrollOffset: () => 12,
                isViewportFollowing: () => false,
                queueViewportOffset: (offset: number) => events.push(`queue:${offset}`),
                scrollViewportToOffset: () => { events.push('offset'); return true; },
                scrollViewportToEdge: () => { events.push('edge'); return true; }
            } as any
        }));
        const begin = () => events.push('begin');
        const end = () => events.push('end');
        await ui.switchSession(async () => { state.sessionId = 'session-b'; }, () => state.sessionId, begin, end);
        events.length = 0;
        await ui.switchSession(async () => { state.sessionId = 'session-a'; }, () => state.sessionId, begin, end);
        // The saved row must be part of the first frame, not a post-frame jump.
        expect(events).toEqual(['begin', 'queue:12', 'end']);
    }

    @Test('a restore failure still closes the tab render transaction')
    async restoreFailureClosesRenderBatch() {
        const events: string[] = [];
        let failRestore = false;
        const state: any = {
            sessionId: 'session-a', messages: [], input: '', inputCursor: 0,
            pendingAttachments: [], selectedMessageId: '', messagesFocused: false,
            messageDetailOpen: false, messageDetailScroll: 0, messagesNewCount: 0,
            transcriptFollowing: true,
            setInput(value: string, cursor: number) { this.input = value; this.inputCursor = cursor; },
            setPendingAttachments(value: any[]) { this.pendingAttachments = value; },
            setMessagesFocused(value: boolean) { this.messagesFocused = value; },
            openMessageDetail() { this.messageDetailOpen = true; },
            syncTranscriptFollowing() { this.transcriptFollowing = false; }
        };
        const ui = new AgentConsoleSessionUiState(() => ({
            state,
            surfaceAccessor: {
                getViewportScrollOffset: () => 12,
                isViewportFollowing: () => false,
                queueViewportOffset: () => {
                    if (failRestore) throw new Error('restore failed');
                    events.push('queue');
                },
                scrollViewportToOffset: () => { events.push('offset'); return true; },
                scrollViewportToEdge: () => { events.push('edge'); return true; }
            } as any
        }));
        const begin = () => events.push('begin');
        const end = () => events.push('end');
        await ui.switchSession(async () => { state.sessionId = 'session-b'; }, () => state.sessionId, begin, end);
        failRestore = true;
        events.length = 0;
        let failure: unknown;
        try {
            await ui.switchSession(async () => { state.sessionId = 'session-a'; }, () => state.sessionId, begin, end);
        } catch (error) {
            failure = error;
        }
        expect(failure).toBeTruthy();
        expect(events).toContain('end');
        expect(events.filter(event => event === 'end')).toHaveLength(1);
    }

    @Test('switching a tab never shows the previous tab transcript')
    async switchDoesNotLeakMessagesWhileLoading() {
        const aMessages = messages('alpha', 24);
        const bMessages = messages('beta', 18);
        let releaseB: (page: any) => void = () => undefined;
        let loadingB = false;
        const harness = await this.createHarness({
            ...this.baseService({ 'session-a': aMessages }),
            loadMessagesPage: (sessionId: string) => {
                if (sessionId === 'session-b') {
                    loadingB = true;
                    return new Promise(resolve => {
                        releaseB = (page: any) => resolve(page);
                    });
                }
                return Promise.resolve({ messages: aMessages, hasMore: false });
            }
        });
        try {
            harness.state.setMessages(aMessages as any);
            await settle();
            harness.surface.render();
            expect(harness.screen().some(line => line.includes('alpha message'))).toBe(true);

            const switching = harness.instance.openSession('session-b');
            for (let index = 0; index < 64 && !loadingB; index++) {
                await Promise.resolve();
            }
            expect(loadingB).toBe(true);
            // While the target page is still loading, the previous tab's
            // transcript must already be gone (no cross-tab flash).
            expect(harness.state.messages.some((m: any) => String(m.id).startsWith('alpha'))).toBe(false);
            harness.surface.render();
            expect(harness.screen().some(line => line.includes('alpha message'))).toBe(false);
            // Chrome stays pinned during the switch as well.
            expect(harness.screen()[0]).toContain('Beta');
            expect(harness.screen().some(line => line.trimStart().replace(/^[│┃║]\s*/, '').startsWith('>'))).toBe(true);

            releaseB({ messages: bMessages, hasMore: false });
            await switching;
            await settle();
            harness.surface.render();
            const screen = harness.screen();
            expect(harness.state.messages.every((m: any) => String(m.id).startsWith('beta'))).toBe(true);
            expect(screen.some(line => line.includes('alpha message'))).toBe(false);
            expect(screen.some(line => line.includes('beta message'))).toBe(true);
            expect(screen[0]).toContain('Beta');
            expect(screen.slice(-5).some(line => line.trimStart().replace(/^[│┃║]\s*/, '').startsWith('>'))).toBe(true);
        } finally {
            harness.surface.destroy();
        }
    }

    @Test('a switched tab lands on its own latest message instead of the previous scroll position')
    async switchResetsScrollAndFollowsTail() {
        const aMessages = messages('alpha', 45);
        const bMessages = messages('beta', 40);
        const harness = await this.createHarness(this.baseService({
            'session-a': aMessages,
            'session-b': bMessages
        }));
        try {
            harness.state.setMessages(aMessages as any);
            await settle();
            harness.surface.render();
            expect(harness.surface.scrollViewport(9)).toBe(true);
            harness.surface.render();
            expect(harness.surface.viewportScrollOffset).toBeGreaterThan(0);

            await harness.instance.openSession('session-b');
            await settle();
            harness.surface.render();

            expect(harness.surface.viewportScrollOffset).toEqual(0);
            expect(harness.surface.viewportFollowing).toBe(true);
            expect(harness.state.transcriptFollowing).toBe(true);
            expect(harness.state.messagesNewCount).toEqual(0);
            expect(harness.state.messagesFocused).toBe(false);
            const screen = harness.screen();
            expect(screen.some(line => line.includes('beta message 39'))).toBe(true);
            expect(screen.some(line => line.includes('alpha message'))).toBe(false);
            expect(screen.slice(-5).some(line => line.trimStart().replace(/^[│┃║]\s*/, '').startsWith('>'))).toBe(true);
        } finally {
            harness.surface.destroy();
        }
    }

    @Test('new-message counters and drafts belong to the tab that owns them')
    async newCountAndDraftDoNotLeakAcrossTabs() {
        const aMessages = messages('alpha', 30);
        const bMessages = messages('beta', 12);
        const harness = await this.createHarness(this.baseService({
            'session-a': aMessages,
            'session-b': bMessages
        }));
        try {
            harness.state.setMessages(aMessages as any);
            await settle();
            harness.surface.render();
            // Simulate "reading history" for the counter contract without
            // depending on the DI surface accessor used by the real host.
            harness.state.setTranscriptFollowProvider(() => false);
            harness.state.syncTranscriptFollowing();
            harness.state.appendMessage({
                id: 'alpha-extra', role: 'assistant', content: 'alpha extra', createdAt: 99
            } as any);
            await settle();
            expect(harness.state.messagesNewCount).toBeGreaterThan(0);
            harness.state.setInput('draft from alpha', 15);
            await settle();

            await harness.instance.openSession('session-b');
            await settle();
            harness.surface.render();

            expect(harness.state.messagesNewCount).toEqual(0);
            expect(harness.state.input).toEqual('');
            expect(harness.state.messages.every((m: any) => String(m.id).startsWith('beta'))).toBe(true);

            await harness.instance.openSession('session-a');
            await settle();
            harness.surface.render();
            expect(harness.state.messages.every((m: any) => String(m.id).startsWith('alpha'))).toBe(true);
            // Each tab keeps its own composer draft.
            expect(harness.state.input).toEqual('draft from alpha');
            expect(harness.screen()[0]).toContain('Alpha');
        } finally {
            harness.surface.destroy();
        }
    }

    @Test('each tab keeps its own scroll position, draft and message state')
    async eachTabKeepsOwnScrollAndDraft() {
        const aMessages = messages('alpha', 45);
        const bMessages = messages('beta', 40);
        const harness = await this.createHarness(this.baseService({
            'session-a': aMessages,
            'session-b': bMessages
        }));
        try {
            harness.state.setMessages(aMessages as any);
            await settle();
            harness.surface.render();
            harness.state.setInput('draft alpha', 11);
            expect(harness.surface.scrollViewport(12)).toBe(true);
            harness.surface.render();
            const aOffset = harness.surface.viewportScrollOffset;
            expect(aOffset).toBeGreaterThan(0);

            // First visit to B: no state inherited from A.
            await harness.instance.openSession('session-b');
            await settle();
            harness.surface.render();
            expect(harness.state.input).toEqual('');
            expect(harness.surface.viewportScrollOffset).toEqual(0);
            expect(harness.surface.viewportFollowing).toBe(true);

            harness.state.setInput('draft beta', 10);
            expect(harness.surface.scrollViewport(30)).toBe(true);
            harness.surface.render();
            const bOffset = harness.surface.viewportScrollOffset;
            expect(bOffset).toBeGreaterThan(aOffset);

            // Back to A: its own draft and reading row, not B's.
            await harness.instance.openSession('session-a');
            await settle();
            harness.surface.render();
            expect(harness.state.input).toEqual('draft alpha');
            expect(harness.surface.viewportScrollOffset).toEqual(aOffset);
            expect(harness.surface.viewportFollowing).toBe(false);

            // Back to B: B's own draft and reading row.
            await harness.instance.openSession('session-b');
            await settle();
            harness.surface.render();
            expect(harness.state.input).toEqual('draft beta');
            expect(harness.surface.viewportScrollOffset).toEqual(bOffset);
            expect(harness.surface.viewportFollowing).toBe(false);
        } finally {
            harness.surface.destroy();
        }
    }
}
