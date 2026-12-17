import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { TuiRenderer, TuiTerminalSurface, TuiTemplateModule } from '@tsdi/components/console';
import { AgentModule } from '@tsdi/agent';
import { AgentConsoleComponent, AgentUiModule } from '../src';
import { flattenProjectSessions } from '../src/AgentConsoleProjectProjection';

async function settle(times = 64): Promise<void> {
    for (let index = 0; index < times; index++) {
        await Promise.resolve();
    }
}

@Suite('session/project dialogs')
export class SessionProjectDialogsTest {
    ctx!: ApplicationContext;
    ref!: ComponentRef<AgentConsoleComponent>;
    surface!: TuiTerminalSurface;
    instance!: any;
    state!: any;
    projectGroups: any[] = [];

    @Before()
    async init() {
        this.ctx = await Application.run(AgentModule, {
            deps: [AgentUiModule, TuiTemplateModule, ComponentsModule]
        });
        this.ref = this.ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: this.ctx });
        await this.ref.render();
        this.instance = this.ref.instance;
        this.state = this.instance.sessionState;
        this.projectGroups = [{
            projectKey: 'proj-a', projectId: 'proj-a', label: 'Project A', workspace: '/w',
            sessionCount: 2, lastActiveAt: 2000,
            sessions: [
                { id: 's0', current: true, title: 'Fix login flow', messageCount: 12, lastActiveAt: 2000 },
                { id: 's1', current: false, title: 'Refactor runtime', messageCount: 8, lastActiveAt: 1500 }
            ]
        }, {
            projectKey: 'proj-b', projectId: 'proj-b', label: 'Project B', workspace: '/w',
            sessionCount: 1, lastActiveAt: 1000,
            sessions: [{ id: 's2', current: false, title: 'Docs pass', messageCount: 5, lastActiveAt: 1000 }]
        }];
        this.instance.sessionService = new Proxy({}, {
            get: (_target, prop: string) => {
                const stub: any = {
                    ensureSession: async (id?: string) => ({ id: id || 's0', archived: false, workspace: '/w' }),
                    loadMessagesPage: async () => ({ messages: [], hasMore: false }),
                    listProjectSessions: async () => this.projectGroups,
                    listSessions: async () => [],
                    listSections: async () => [],
                    listUserMessages: async () => [],
                    listApprovals: async () => [],
                    listCodingTasks: async () => [],
                    loadTodoPlan: async () => []
                };
                return stub[prop] || (async () => undefined);
            }
        });
        this.state.configure({ sessionId: 's0', workspace: '/w' });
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
            scrollViewportToEdge: (edge: 'start' | 'end') => this.surface.scrollViewportToEdge(edge),
            invalidateRenderCache: () => this.surface.invalidateRenderCache(),
            beginRenderBatch: () => this.surface.beginRenderBatch(),
            endRenderBatch: () => this.surface.endRenderBatch(),
            getLastRenderedLines: () => this.surface.lastRenderedLines,
            getTerminalSize: () => ({ cols: 100, rows: 32 })
        };
    }

    @After()
    async clean() {
        this.surface?.destroy();
        await this.ctx?.close();
    }

    @Test('/sessions opens a searchable dialog with the project sessions')
    async sessionsPanel() {
        await this.instance.handleCommand('/sessions');
        await settle();
        expect(this.state.selectMenu?.title).toEqual('Sessions');
        const labels = (this.state.selectMenu?.options || []).map((option: any) => option.label);
        expect(labels.join('\n')).toContain('Fix login flow');
        expect(labels.join('\n')).toContain('Refactor runtime');
        this.surface.render();
        expect(this.surface.lastRenderedLines.join('\n')).not.toContain('Load more');
        await this.state.cancelSelectMenu();
        await settle();
    }

    @Test('the sessions dialog groups rows under recency headers')
    async sessionsGroups() {
        this.state.openSelectMenu('Sessions', [
            { label: 'Today task', value: 'a', group: 'Today' },
            { label: 'Also today', value: 'b', group: 'Today' },
            { label: 'Old task', value: 'c', group: 'Older' }
        ], 0, 'up/down move   enter confirm   esc close', 'sessions');
        await settle();
        this.surface.render();
        const text = this.surface.lastRenderedLines.join('\n');
        expect(text).toContain('Today task');
        expect(text).toContain('Old task');
        // One header per group, never per row.
        expect(text.split('─ Today ─').length - 1).toEqual(1);
        expect(text.split('─ Older ─').length - 1).toEqual(1);
        // Headers carry no option index: selecting still resolves the row.
        await this.state.confirmSelectMenu('c');
        await settle();
        expect(this.state.selectMenu).toBeUndefined();
    }

    @Test('/projects offers every project and no load-more row')
    async projectsDialog() {
        void this.instance.handleCommand('/projects');
        await settle();
        this.surface.render();
        const options = (this.state.selectMenu?.options || []).map((option: any) => option.label);
        expect(options).toEqual(['Project A (2)', 'Project B (1)']);
        expect(this.surface.lastRenderedLines.join('\n')).not.toContain('Load more');
        await this.state.confirmSelectMenu('proj-a');
        await settle();
        // The second picker names the project label, not its raw key.
        expect(this.state.selectMenu?.title).toEqual('Sessions in Project A');
        expect((this.state.selectMenu?.options || []).map((option: any) => option.value)).toEqual(['s0', 's1']);
        // Esc in the session picker returns to the project list, so close the
        // remaining project picker to finish the flow.
        await this.state.cancelSelectMenu();
        await settle();
        await this.state.cancelSelectMenu();
        await settle();
    }

    @Test('the /sessions dialog filters live and opens the highlighted session')
    async sessionsDialogSearch() {
        await this.instance.handleCommand('/sessions');
        await settle();
        expect(this.state.selectMenu?.title).toEqual('Sessions');
        expect((this.state.selectMenu?.options || []).map((option: any) => option.value)).toEqual(['s0', 's1']);
        expect(this.state.focusLayers.handleMenuInput('refactor', 'refactor')).toEqual(true);
        expect((this.state.selectMenu?.options || []).map((option: any) => option.value)).toEqual(['s1']);
        await this.state.confirmSelectMenu('s1');
        await settle();
        expect(this.state.sessionId).toEqual('s1');
    }

    @Test('archived sessions carry a badge in the /sessions dialog')    async archivedBadge() {
        this.projectGroups[0].sessions[1].archived = true;
        await this.instance.handleCommand('/sessions');
        await settle();
        const labels = (this.state.selectMenu?.options || []).map((option: any) => option.label).join('\n');
        expect(labels).toContain('Refactor runtime');
        expect(labels).toContain('[archived]');
        await this.state.cancelSelectMenu();
        await settle();
    }

    @Test('/projects: Esc in the session picker returns to the project list')
    async projectsEscReturnsToProjects() {
        const pending = this.instance.handleCommand('/projects');
        await settle();
        expect(this.state.selectMenu?.title).toEqual('Projects');
        await this.state.confirmSelectMenu('proj-a');
        await settle();
        expect(this.state.selectMenu?.title).toEqual('Sessions in Project A');
        // Esc (cancel) in the second picker goes back one level instead of
        // closing the whole /projects flow.
        await this.state.cancelSelectMenu();
        await settle();
        expect(this.state.selectMenu?.title).toEqual('Projects');
        expect((this.state.selectMenu?.options || []).map((option: any) => option.value))
            .toEqual(['proj-a', 'proj-b']);
        // Esc again closes the flow.
        await this.state.cancelSelectMenu();
        expect(await pending).toEqual(true);
        expect(this.state.selectMenu).toBeUndefined();
    }

    @Test('/sessions explains an empty search instead of showing a blank picker')
    async emptySearchState() {
        await this.instance.handleCommand('/sessions zzz-missing');
        await settle();
        this.surface.render();
        expect(this.surface.lastRenderedLines.join('\n')).toContain('No sessions matching');
        this.instance.clearNotice();
        this.state.closeTextOverlay();
        await settle();
    }

    @Test('a tall dialog keeps its title and close affordance inside the viewport')
    async tallDialogClipping() {
        this.instance.clearNotice();
        this.state.closeTextOverlay();
        await this.state.cancelSelectMenu();
        this.state.openSelectMenu(
            'Very tall dialog',
            Array.from({ length: 40 }, (_value, index) => ({ label: `Choice ${index + 1}`, value: `v${index}` })),
            0,
            'up/down move   enter confirm   esc close'
        );
        await settle();
        this.surface.render();
        const lines = this.surface.lastRenderedLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, ''));
        const titleRow = lines.findIndex(line => line.includes('Very tall dialog'));
        const closeTarget = this.surface.clickTargets.find(target =>
            /(?:^|\s)dialog-close(?:\s|$)/.test(String((target.node as any)?.getAttribute?.('class') || '')));
        const closeRow = closeTarget ? closeTarget.y : -1;
        const inputRow = lines.findIndex(line => line.includes('Ask code or files'));
        expect(titleRow).toBeGreaterThan(0);
        // Window position and hint stay readable when the list is clipped.
        expect(lines.join('\n')).toContain('1-12/40');
        expect(lines[titleRow]).not.toContain('Choice');
        expect(lines.some(line => line.includes('esc close'))).toEqual(true);
        // The menu is a filled block: no simulated frame, and the ✕ folds into
        // the header row on the right so it never scrolls with the body.
        expect(lines[titleRow].trimStart().startsWith('│')).toEqual(false);
        expect(lines[closeRow].trimStart().startsWith('│')).toEqual(false);
        expect(closeRow).toBe(titleRow);
        expect(lines[closeRow]).toContain('✕');
        expect(lines[closeRow].trimEnd().endsWith('✕')).toEqual(true);
        // No option is painted below the menu (never covers the composer).
        const optionRows = lines.map((line, index) => (line.includes('Choice') ? index : -1)).filter(index => index >= 0);
        expect(Math.max(...optionRows)).toBeLessThan(inputRow);
        // Clicking the ✕ dismisses without selecting anything.
        this.surface.dispatchMouse({ button: 0, x: closeTarget!.x + 1, y: closeRow + 1, release: false });
        this.surface.dispatchMouse({ button: 0, x: closeTarget!.x + 1, y: closeRow + 1, release: true });
        await settle();
        expect(this.state.selectMenu).toBeUndefined();
    }

    @Test('project groups without a sessions array do not crash the picker')
    async tolerantGroups() {
        expect(flattenProjectSessions([{ projectKey: 'x', label: 'X', workspace: '/w', sessionCount: 0, lastActiveAt: 1 } as any]))
            .toEqual([]);
    }

    @Test('a missing project-group payload degrades to an empty picker')
    async tolerantPayload() {
        expect(flattenProjectSessions(undefined as any)).toEqual([]);
        expect(flattenProjectSessions(null as any)).toEqual([]);
    }
}
