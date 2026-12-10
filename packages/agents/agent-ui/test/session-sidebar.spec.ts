import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { InMemoryCommandExecutionControl, AgentModule } from '@tsdi/agent';
import { Application, ApplicationContext } from '@tsdi/core';
import { ComponentFactory, ComponentsModule } from '@tsdi/components';
import { TuiRenderer, TuiTerminalSurface, TuiTemplateModule } from '@tsdi/components/console';
import { AgentConsoleComponent, AgentUiModule } from '../src';
import { AgentConsoleSidebarComponent } from '../src/AgentConsoleSidebar';
import { AgentConsoleSessionState } from '../src/AgentConsoleSessionState';
import { buildCommandHandlerState } from '../src/AgentConsoleCommandHandlerContext';
import { ansiScreenLines, createAnsiScreenBuffer, feedAnsiScreen } from './ansi-screen';

function webState(): AgentConsoleSessionState {
    const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
    state.webHost = true;
    return state;
}

@Suite('shared session sidebar')
export class SessionSidebarTest {
    @Test('summarizes current todos, recent context, MCP tools and model limits')
    projection() {
        const sidebar = new AgentConsoleSidebarComponent();
        sidebar.state = Object.assign(webState(), {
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

    @Test('keeps empty sections visible in the browser drawer')
    placeholders() {
        const sidebar = new AgentConsoleSidebarComponent();
        sidebar.state = webState();
        expect(sidebar.sections.map(section => section.id)).toEqual(['todos', 'files', 'mcp', 'limits']);
        sidebar.state.tools = [{ name: 'mcp.docs.search', active: true }];
        expect(sidebar.sections.map(section => section.id)).toEqual(['todos', 'files', 'mcp', 'limits']);
    }

    @Test('the sidebar command is web-only and explains itself in the terminal')
    webOnlyCommand() {
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        const host = buildCommandHandlerState(state);
        host.toggleSidebar();
        expect(state.sidebarOpen).toBe(false);
        expect(state.notice).toContain('Web console');
        state.webHost = true;
        host.toggleSidebar();
        expect(state.sidebarOpen).toBe(true);
    }

    @Test('does not render a right-hand sidebar in the terminal console')
    async terminalDockRemoved() {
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
            expect(frame).toContain('Review the sidebar');
            expect(frame).not.toContain('Session information');
            expect(frame).not.toContain('Context files');
            expect(frame).not.toContain('Context limit');
            expect(rows.every(row => row.length <= 120)).toBe(true);
        } finally {
            surface?.destroy();
            await (ctx as ApplicationContext).close();
        }
    }
}
