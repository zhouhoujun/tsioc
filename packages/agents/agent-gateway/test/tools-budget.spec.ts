import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { RandomUuidGenerator } from '@tsdi/core';
import { AppRpcServer } from '../src/app-rpc/AppRpcServer';

function buildServer(tools: any) {
    return new AppRpcServer(
        {} as any,
        new RandomUuidGenerator(),
        {} as any,
        {} as any,
        tools,
        {} as any,
        {} as any,
        { track: () => undefined } as any,
        {} as any
    );
}

@Suite('tools.budget RPC')
export class ToolsBudgetRpcTest {
    @Test('forwards the session-scoped callable schema budget from the tool registry')
    async budget() {
        const calls: Array<string | undefined> = [];
        const budget = { total: 5, count: 3, compacted: 2, chars: 420, estimatedTokens: 105 };
        const server = buildServer({
            getToolDefinitions: () => [],
            getCallableToolSchemaBudget: (sessionId?: string) => {
                calls.push(sessionId);
                return budget;
            }
        });
        const result = await (server as any).dispatch('tools.budget', { sessionId: 's1' }, {});
        expect(result).toEqual(budget);
        expect(calls).toEqual(['s1']);
        await (server as any).dispatch('tools.budget', {}, {});
        expect(calls).toEqual(['s1', undefined]);
    }

    @Test('capabilities advertise the budget method')
    async capabilities() {
        const server = buildServer({ getToolDefinitions: () => [] });
        const capabilities = await (server as any).dispatch('app.capabilities', {}, {});
        expect(capabilities.methods).toContain('tools.budget');
        expect(capabilities.contractSchemas.methods['tools.budget'].result.properties.compacted).toBeTruthy();
    }
}
