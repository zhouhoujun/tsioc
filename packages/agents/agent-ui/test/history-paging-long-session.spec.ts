import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { TuiRenderer, TuiTerminalSurface, TuiTemplateModule } from '@tsdi/components/console';
import { AgentModule } from '@tsdi/agent';
import { AgentConsoleComponent, AgentConsoleMessagesPanelComponent, AgentUiModule } from '../src';
import { syncConsoleTranscriptWindow } from '../src/AgentConsoleTranscriptWindowController';

const MAX_MOUNTED_MESSAGES = 200;

async function settle(times = 96): Promise<void> {
    for (let index = 0; index < times; index++) {
        await Promise.resolve();
    }
}

function history(count: number): any[] {
    return Array.from({ length: count }, (_value, index) => ({
        id: `h${index}`,
        role: index % 2 === 0 ? 'user' : 'assistant',
        content: index % 2 === 0
            ? `history request ${index}`
            : `history answer ${index}\nsecond line ${index}`,
        createdAt: index
    }));
}

/**
 * Deterministic long-history paging over the real TUI surface. The PTY deep
 * run cannot see pages whose prepend preserves the reading row, so this spec
 * drives `onTerminalViewportTop` directly and measures merge + frame cost.
 */
@Suite('agent console long history paging')
export class AgentConsoleLongHistoryPagingTest {
    ctx!: ApplicationContext;
    ref!: ComponentRef<AgentConsoleComponent>;
    surface!: TuiTerminalSurface;
    instance!: any;
    state!: any;
    data = history(1000);

    @Before()
    async init() {
        this.ctx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        this.ref = this.ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: this.ctx });
        await this.ref.render();
        this.instance = this.ref.instance;
        this.state = this.instance.sessionState;
        this.instance.sessionService = new Proxy({}, {
            get: (_target, prop: string) => {
                if (prop === 'loadMessagesPage') {
                    return async (id: string, _context: any, options: any = {}) => {
                        const limit = Math.max(1, Number(options.limit) || 50);
                        if (!options.cursor) {
                            const messages = this.data.slice(-limit);
                            return { messages, hasMore: this.data.length > limit, nextCursor: messages[0]?.id };
                        }
                        const index = this.data.findIndex(item => String(item.id) === String(options.cursor));
                        const end = index < 0 ? this.data.length : index;
                        const start = Math.max(0, end - limit);
                        return {
                            messages: this.data.slice(start, end),
                            hasMore: start > 0,
                            nextCursor: this.data[start]?.id
                        };
                    };
                }
                const stub: any = {
                    ensureSession: async (id?: string) => ({ id: id || 'H0', archived: false, workspace: '/w' }),
                    loadMessages: async () => this.data.slice(),
                    listProjectSessions: async () => [],
                    listSessions: async () => [{ id: 'H0', current: true, title: 'History', workspace: '/w' }],
                    listSections: async () => [],
                    listUserMessages: async () => [],
                    listApprovals: async () => [],
                    listCodingTasks: async () => [],
                    loadTodoPlan: async () => []
                };
                return stub[prop] || (async () => undefined);
            }
        });
        this.state.setOpenSessionIds(['H0']);
        this.state.configure({ sessionId: 'H0' });
        this.surface = new TuiTerminalSurface({
            renderer: this.ctx.get(TuiRenderer),
            root: this.ref.elementRef.nativeElement,
            width: 100,
            height: 32,
            nativeScrollback: false,
            scrollViewport: true,
            scrollRegionId: 'transcript',
            footerRegionId: 'footer',
            output: { write() {} }
        });
        this.instance.surfaceAccessor = {
            getViewportScrollOffset: () => this.surface.viewportScrollOffset,
            isViewportFollowing: () => this.surface.viewportFollowing,
            scrollViewport: (delta: number) => this.surface.scrollViewport(delta),
            scrollViewportToRow: (row: number) => this.surface.scrollViewportToRow(row),
            scrollViewportToOffset: (offset: number) => this.surface.scrollViewportToOffset(offset),
            queueViewportOffset: (offset: number) => this.surface.queueViewportOffset(offset),
            queueViewportRow: (row: number) => this.surface.queueViewportRow(row),
            scrollViewportToEdge: (edge: 'start' | 'end') => this.surface.scrollViewportToEdge(edge),
            invalidateRenderCache: () => this.surface.invalidateRenderCache(),
            beginRenderBatch: () => this.surface.beginRenderBatch(),
            endRenderBatch: () => this.surface.endRenderBatch(),
            getLastRenderedLines: () => this.surface.lastRenderedLines,
            getTerminalSize: () => ({ cols: 100, rows: 32 }),
            getTerminalViewportRows: () => this.surface.viewportAvailableRows ?? 24
        };
        await this.instance.openSession('H0');
        await settle();
        this.surface.render();
    }

    @After()
    async clean() {
        this.surface?.destroy();
        await this.ctx?.close();
    }

    protected panel(): AgentConsoleMessagesPanelComponent {
        return this.ref.hostView.query(AgentConsoleMessagesPanelComponent)?.instance!;
    }

    protected async loadOlderPage(): Promise<void> {
        const before = this.state.messages.length;
        this.instance.onTerminalViewportTop();
        for (let index = 0; index < 200 && this.state.messages.length === before; index++) {
            await Promise.resolve();
        }
        await settle();
        this.surface.render();
    }

    @Test('loading every history page keeps the mounted window bounded')
    async deepHistoryKeepsMountedWindowBounded() {
        const pages: number[] = [];
        const renderer: any = this.ctx.get(TuiRenderer);
        const original = renderer.renderToTuiLayout.bind(renderer);
        let renders = 0;
        renderer.renderToTuiLayout = (...args: any[]) => {
            renders += 1;
            return original(...args);
        };
        try {
            let page = 0;
            while (this.state.messagesHasMore && page < 40) {
                this.surface.scrollViewportToEdge('start');
                await settle();
                this.surface.render();
                renders = 0;
                await this.loadOlderPage();
                pages.push(renders);
                page += 1;
            }
        } finally {
            renderer.renderToTuiLayout = original;
        }
        expect(pages.length).toEqual(19);
        expect(this.state.messages.length).toEqual(1000);
        // One frame paints the loading flag, one paints the merged page; the
        // deferred bindings of the prepend still coalesce into a single frame.
        expect(pages.every(count => count <= 2)).toEqual(true);
        // Reading history (not following) must still keep the mounted window
        // bounded instead of mounting all 1000 loaded messages.
        this.state.syncTranscriptFollowing();
        await settle();
        this.surface.render();
        expect(this.state.transcriptFollowing).toEqual(false);
        // Walk the mounted window to the oldest rows of the loaded transcript.
        for (let index = 0; index < 8; index++) {
            this.surface.scrollViewportToEdge('start');
            syncConsoleTranscriptWindow(this.instance, true);
            await settle();
            this.surface.render();
        }
        expect(this.panel().renderedMessageItems.length)
            .toBeLessThanOrEqual(MAX_MOUNTED_MESSAGES);
        // The oldest loaded row is reachable at the window top.
        const oldest = this.panel().renderedMessageItems[0];
        expect(String(oldest?.lines?.[0]?.messageId)).toEqual('h0');
    }

    @Test('reading back from the tail shifts the window without losing either edge')
    async tailAndWindowShiftStayReachable() {
        while (this.state.messagesHasMore) {
            await this.loadOlderPage();
        }
        // Return to the latest row (following), then scroll up into history.
        this.surface.scrollViewportToEdge('end');
        this.state.syncTranscriptFollowing();
        await settle();
        this.surface.render();
        expect(this.surface.viewportFollowing).toEqual(true);
        const tail = this.panel().renderedMessageItems;
        expect(String(tail[tail.length - 1]?.lines?.[0]?.messageId)).toEqual('h999');

        this.surface.scrollViewport(600);
        this.state.syncTranscriptFollowing();
        syncConsoleTranscriptWindow(this.instance);
        await settle();
        this.surface.render();
        const window = this.panel().renderedMessageItems;
        expect(window.length).toBeGreaterThan(0);
        expect(window.length).toBeLessThanOrEqual(MAX_MOUNTED_MESSAGES);
        // Scrolling to the mounted top walks toward older rows without a hole.
        this.surface.scrollViewportToEdge('start');
        this.instance.onTerminalViewportTop();
        await settle();
        this.surface.render();
        expect(this.panel().renderedMessageItems.length)
            .toBeLessThanOrEqual(MAX_MOUNTED_MESSAGES);
    }

    @Test('a non-focused jump mounts an off-window target and scrolls to it')
    async revealOffWindowMessage() {
        while (this.state.messagesHasMore) {
            await this.loadOlderPage();
        }
        // Leave follow with the window tail-anchored, then jump far back.
        this.surface.scrollViewport(600);
        this.state.syncTranscriptFollowing();
        syncConsoleTranscriptWindow(this.instance);
        await settle();
        this.surface.render();
        expect(this.state.transcriptFollowing).toEqual(false);

        this.state.revealMessageAction?.('h0');
        await settle();
        this.surface.render();
        expect(this.state.virtualWindowStart).toEqual(0);
        expect(this.surface.lastRenderedLines.join('\n')).toContain('history request 0');
        expect(this.panel().renderedMessageItems.length)
            .toBeLessThanOrEqual(MAX_MOUNTED_MESSAGES);
    }
}
