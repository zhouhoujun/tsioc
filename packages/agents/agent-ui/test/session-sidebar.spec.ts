import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { InMemoryCommandExecutionControl } from '@tsdi/agent';
import { Application, ApplicationContext } from '@tsdi/core';
import { ComponentFactory, ComponentsModule } from '@tsdi/components';
import { TuiRenderer, TuiTerminalSurface, TuiTemplateModule } from '@tsdi/components/console';
import { AgentModule } from '@tsdi/agent';
import { AgentConsoleComponent, AgentUiModule } from '../src';
import { AgentConsoleSidebarComponent, SIDEBAR_TEXT_COLUMNS, terminalSidebarVisible } from '../src/AgentConsoleSidebar';
import { AgentConsoleSessionState } from '../src/AgentConsoleSessionState';
import { ansiScreenLines, createAnsiScreenBuffer, feedAnsiScreen } from './ansi-screen';

@Suite('shared session sidebar')
export class SessionSidebarTest {
    @Test('summarizes current todos, recent context, MCP tools and model limits')
    projection() {
        const sidebar = new AgentConsoleSidebarComponent();
        sidebar.state = Object.assign(new AgentConsoleSessionState(new InMemoryCommandExecutionControl()), {
            planTodos: [{ id: 'todo', content: 'Review changes', status: 'in_progress' }],
            referenceItems: [{ path: 'notes.md' }, { path: 'missing.md', error: 'unavailable' }],
            messages: [{ role: 'user', metadata: { mentionFiles: ['notes.md', 'src/app.ts'] } }],
            tools: [{ name: 'mcp.docs.search', active: true }, { name: 'mcp.docs.read', active: false }],
            turnTokenUsage: { promptTokens: 200 }, modelContextWindow: 4096
        });
        const sections = sidebar.sections.map(section => section.rows.map(row => row.text));
        expect(sections).toEqual([
            ['In progress · Review changes'], ['notes.md', 'src/app.ts'],
            ['docs · 1/2 tools active'], ['200 / 4096 tokens']
        ]);
    }

    @Test('omits empty sections instead of rendering placeholder rows')
    placeholders() {
        const sidebar = new AgentConsoleSidebarComponent();
        sidebar.state = Object.assign(new AgentConsoleSessionState(new InMemoryCommandExecutionControl()), {
            tools: [{ name: 'echo', toolset: 'builtin', active: true }]
        });
        expect(sidebar.sections).toEqual([]);
        sidebar.state.tools = [{ name: 'mcp.docs.search', active: true }];
        expect(sidebar.sections.map(section => section.id)).toEqual(['mcp']);
        const web = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        web.webHost = true;
        sidebar.state = web;
        expect(sidebar.sections.map(section => section.id)).toEqual(['todos', 'files', 'mcp', 'limits']);
    }

    @Test('clips long terminal rows instead of wrapping inside the dock')
    terminalRows() {
        const sidebar = new AgentConsoleSidebarComponent();
        sidebar.state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        const long = 'packages/components/console/styles/console.scss';
        const clipped = sidebar.fit(long);
        expect(clipped.endsWith('…')).toBe(true);
        expect(clipped.length).toBeLessThanOrEqual(SIDEBAR_TEXT_COLUMNS);
        const web = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        web.webHost = true;
        sidebar.state = web;
        expect(sidebar.fit(long)).toBe(long);
    }

    @Test('uses a 110-column threshold and preserves native scrollback')
    layout() {
        const usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
        const state = {
            webHost: false, messageLayout: 'viewport' as const, sidebarHidden: false, tabStripColumns: 110,
            messages: [], planTodos: [{ id: 't1', content: 'Todo', status: 'pending' as const }], referenceItems: [],
            tools: [], modelContextWindow: 0, tokenUsage: usage, turnTokenUsage: usage
        };
        expect(terminalSidebarVisible(state)).toBe(true);
        expect(terminalSidebarVisible({ ...state, tabStripColumns: 109 })).toBe(false);
        expect(terminalSidebarVisible({ ...state, sidebarHidden: true })).toBe(false);
        expect(terminalSidebarVisible({ ...state, messageLayout: 'scrollback' })).toBe(false);
    }

    @Test('stays hidden on a fresh session until there is session content')
    emptySession() {
        const usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
        const state = {
            webHost: false, messageLayout: 'viewport' as const, sidebarHidden: false, tabStripColumns: 160,
            messages: [{ id: 'm1', role: 'assistant' as const, content: 'hello', createdAt: 1 }],
            planTodos: [], referenceItems: [], tools: [{ name: 'echo', toolset: 'builtin', active: true }],
            modelContextWindow: 0, tokenUsage: usage, turnTokenUsage: usage
        };
        expect(terminalSidebarVisible(state)).toBe(false);
        expect(terminalSidebarVisible({ ...state, planTodos: [{ id: 't1', content: 'Todo', status: 'pending' as const }] })).toBe(true);
        expect(terminalSidebarVisible({ ...state, referenceItems: [{ alias: 'notes', path: 'notes.md' }] })).toBe(true);
        expect(terminalSidebarVisible({ ...state, tools: [{ name: 'mcp.docs.search', active: true }] })).toBe(true);
        expect(terminalSidebarVisible({ ...state, modelContextWindow: 128000 })).toBe(false);
        expect(terminalSidebarVisible({ ...state, messages: [{ id: 'm2', role: 'user' as const, content: 'hi', createdAt: 2, metadata: { mentionFiles: ['notes.md'] } }] })).toBe(true);
    }

    @Test('renders the padded dock in the shared terminal surface')
    async terminalDock() {
        const ctx = await Application.run(AgentModule, { deps: [AgentUiModule, TuiTemplateModule, ComponentsModule] });
        let surface: TuiTerminalSurface | undefined;
        try {
            const ref = ctx.get(ComponentFactory).create(AgentConsoleComponent, { injector: ctx });
            await ref.render();
            const state = ref.instance.sessionState as any;
            state.sessionId = 'sidebar-dock';
            state.tabStripColumns = 120;
            state.setMessages([
                { id: 'u1', role: 'user', content: 'Review the sidebar', createdAt: 1 },
                { id: 'a1', role: 'assistant', content: 'Done.', createdAt: 2 }
            ] as any);
            state.planTodos = [{ id: 't1', content: 'Polish the session sidebar', status: 'in_progress' }];
            state.referenceItems = [{ alias: 'notes', path: 'src/AgentConsoleSidebar.ts' }];
            state.tools = [{ name: 'mcp.docs.search', active: true }];
            state.modelContextWindow = 128000;
            state.turnTokenUsage = { promptTokens: 2048, completionTokens: 0, totalTokens: 2048 };
            for (let index = 0; index < 80; index++) await Promise.resolve();
            const renderer = ctx.get(TuiRenderer);
            const root = ref.elementRef.nativeElement;
            const buffer = createAnsiScreenBuffer(30, 120);
            surface = new TuiTerminalSurface({
                renderer, root, width: 120, height: 30,
                nativeScrollback: false, scrollViewport: true, scrollRegionId: 'transcript', footerRegionId: 'footer',
                output: { write: value => feedAnsiScreen(buffer, value) }
            });
            surface.attach(root);
            for (let index = 0; index < 80; index++) await Promise.resolve();
            const rows = ansiScreenLines(buffer);
            const frame = rows.join('\n');
            expect(frame).toContain('Session information');
            expect(frame).toMatch(/ │  Session information/);
            expect(frame).toContain('Todos');
            expect(frame).toContain('Context files');
            expect(frame).toContain('MCP');
            expect(frame).toContain('Context limit');
            expect(frame).not.toContain('No todos');
            expect(frame).not.toContain('No context files');
            expect(rows.every(row => row.length <= 120)).toBe(true);
        } finally {
            surface?.destroy();
            await (ctx as ApplicationContext).close();
        }
    }
}
