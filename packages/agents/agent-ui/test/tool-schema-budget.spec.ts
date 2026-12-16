import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { handleTools } from '../src/AgentConsoleRuntimeCommandHandlers';
import { buildCommandHandlerState } from '../src/AgentConsoleCommandHandlerContext';
import { refreshTools, summarizeToolSchema } from '../src/AgentConsoleToolsView';
import { AgentConsoleSessionState } from '../src/AgentConsoleSessionState';

const definitions = [
    { name: 'read_file', description: 'Read a file', inputSchema: { type: 'object', properties: { path: { type: 'string' } } }, toolset: 'filesystem' },
    { name: 'write_file', description: 'Write a file', inputSchema: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } } }, toolset: 'filesystem' }
];

@Suite('tool schema budget')
export class ToolSchemaBudgetTest {
    @Test('estimates active tool schema cost')
    estimate() {
        const report = summarizeToolSchema(definitions);
        expect(report.count).toEqual(2);
        expect(report.chars).toBeGreaterThan(0);
        expect(report.estimatedTokens).toEqual(Math.ceil(report.chars / 4));
        expect(summarizeToolSchema(undefined as any)).toEqual({ count: 0, chars: 0, estimatedTokens: 0 });
    }

    @Test('refreshTools records the report for the active session')
    async refresh() {
        const state: any = {
            sessionId: 's1',
            tools: [],
            setTools(tools: any[]) { this.tools = tools; },
            toToolItem(definition: any, active: boolean) {
                return { name: definition.name, toolset: definition.toolset, active, activationKind: definition.activation?.kind };
            }
        };
        const host: any = { state, loadTools: async () => definitions };
        await refreshTools(host);
        expect(state.toolSchemaReport.count).toEqual(2);
        expect(state.tools.map((tool: any) => tool.name)).toEqual(['read_file', 'write_file']);
        expect(state.tools.every((tool: any) => tool.active)).toEqual(true);
    }

    @Test('refreshTools prefers the registry budget with compacted schema counts')
    async refreshWithBudget() {
        const state: any = {
            sessionId: 's1',
            tools: [],
            setTools(tools: any[]) { this.tools = tools; },
            toToolItem(definition: any, active: boolean) {
                return { name: definition.name, toolset: definition.toolset, active, activationKind: definition.activation?.kind };
            }
        };
        const budget = { total: 5, count: 3, compacted: 2, chars: 420, estimatedTokens: 105 };
        const host: any = {
            state,
            loadTools: async () => definitions,
            loadToolBudget: async (sessionId: string) => sessionId === 's1' ? budget : undefined
        };
        await refreshTools(host);
        expect(state.toolSchemaReport).toEqual({
            total: 5,
            count: 3,
            compacted: 2,
            chars: 420,
            estimatedTokens: 105
        });
        // The tool rows still come from the definitions list.
        expect(state.tools.map((tool: any) => tool.name)).toEqual(['read_file', 'write_file']);
    }

    @Test('refreshTools falls back to a local summary when the budget read fails')
    async refreshWithBudgetFailure() {
        const state: any = {
            sessionId: 's1',
            tools: [],
            setTools(tools: any[]) { this.tools = tools; },
            toToolItem(definition: any, active: boolean) {
                return { name: definition.name, toolset: definition.toolset, active, activationKind: definition.activation?.kind };
            }
        };
        const host: any = {
            state,
            loadTools: async () => definitions,
            loadToolBudget: async () => { throw new Error('tools.budget unavailable'); }
        };
        await refreshTools(host);
        expect(state.toolSchemaReport.count).toEqual(2);
        expect(state.toolSchemaReport.compacted).toEqual(0);
        expect(state.toolSchemaReport.chars).toBeGreaterThan(0);
    }

    @Test('/tools budget reports compacted schemas when present')
    async budgetCompactedNotice() {
        const notices: string[] = [];
        const ctx: any = {
            state: { toolSchemaReport: { total: 5, count: 3, compacted: 2, chars: 420, estimatedTokens: 105 } },
            translator: undefined,
            notify: (message: string) => notices.push(message)
        };
        expect(await handleTools(ctx, 'budget', { command: '/tools', matches: [] })).toEqual(true);
        expect(notices[0]).toContain('3');
        expect(notices[0]).toContain('105');
        expect(notices[0]).toContain('2 compacted via tool_search');
    }

    @Test('/tools budget reads the cached cost through the command context projection')
    async budgetCommandProjection() {
        const state = new AgentConsoleSessionState();
        state.toolSchemaReport = { count: 2, chars: 320, estimatedTokens: 80 };
        const notices: string[] = [];
        const ctx: any = {
            state: buildCommandHandlerState(state),
            translator: undefined,
            notify: (message: string) => notices.push(message)
        };
        expect(await handleTools(ctx, 'budget', { command: '/tools', matches: [] })).toEqual(true);
        expect(notices[0]).toContain('2');
        expect(notices[0]).toContain('80');
        expect(notices[0]).not.toEqual('No tools available.');
    }

    @Test('/tools budget reports the cached schema cost')
    async budgetCommand() {
        const notices: string[] = [];
        const ctx: any = {
            state: { toolSchemaReport: { count: 3, chars: 400, estimatedTokens: 100 } },
            translator: undefined,
            notify: (message: string) => notices.push(message)
        };
        expect(await handleTools(ctx, 'budget', { command: '/tools', matches: [] })).toEqual(true);
        expect(notices[0]).toContain('3');
        expect(notices[0]).toContain('100');
    }
}
