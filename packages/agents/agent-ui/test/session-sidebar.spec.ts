import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { InMemoryCommandExecutionControl } from '@tsdi/agent';
import { AgentConsoleSidebarComponent, terminalSidebarVisible } from '../src/AgentConsoleSidebar';
import { AgentConsoleSessionState } from '../src/AgentConsoleSessionState';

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

    @Test('uses a 110-column threshold and preserves native scrollback')
    layout() {
        const state = { webHost: false, messageLayout: 'viewport' as const, sidebarHidden: false, tabStripColumns: 110 };
        expect(terminalSidebarVisible(state)).toBe(true);
        expect(terminalSidebarVisible({ ...state, tabStripColumns: 109 })).toBe(false);
        expect(terminalSidebarVisible({ ...state, sidebarHidden: true })).toBe(false);
        expect(terminalSidebarVisible({ ...state, messageLayout: 'scrollback' })).toBe(false);
    }
}
