import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { CodeModeCatalog, CodeModeRuntime } from '../code-execution/code-mode';
import { CodeModeTool } from '../code-execution/code-mode.tool';

function definitions() {
    return [
        { name: 'read_file', description: 'read', execution: { readOnly: true }, inputSchema: { type: 'object' } },
        { name: 'mcp.query', description: 'query', execution: { readOnly: true } },
        { name: 'write_file', description: 'write', execution: { readOnly: false } },
        { name: 'code_mode', description: 'self', execution: { readOnly: true } }
    ] as any[];
}

function runtime(options?: any, seen?: any[]) {
    const catalog = new CodeModeCatalog(definitions(), options);
    const calls = seen ?? [];
    return new CodeModeRuntime(catalog, async (name, input) => {
        calls.push([name, input]);
        return { name, input };
    }, options);
}

@Suite('code mode runtime')
export class CodeModeRuntimeTest {
    @Test('catalog exposes read-only tools only by default')
    catalogPolicy() {
        const catalog = new CodeModeCatalog(definitions());
        expect(catalog.list().map(entry => entry.name)).toEqual(['read_file', 'mcp.query']);
        const all = new CodeModeCatalog(definitions(), { allowSideEffects: true, allowedTools: ['read_file', 'write_file'] });
        expect(all.list().map(entry => entry.name)).toEqual(['read_file', 'write_file']);
    }

    @Test('programs call catalog tools through aliases and tools.call')
    callsTools() {
        const seen: any[] = [];
        return runtime(undefined, seen).run(`
            const a = await tools.read_file({ path: 'a.txt' });
            const b = await tools.call('mcp.query', { q: 'x' });
            return { a, b };
        `, { sessionId: 's1' }).then(result => {
            expect(seen).toEqual([
                ['read_file', { path: 'a.txt' }],
                ['mcp.query', { q: 'x' }]
            ]);
            expect((result.result as any).b).toEqual({ name: 'mcp.query', input: { q: 'x' } });
            expect(result.calls).toEqual(2);
        });
    }

    @Test('write tools are denied unless side effects are enabled')
    async deniesWrites() {
        let message = '';
        try {
            await runtime().run("await tools.call('write_file', { path: 'x' });", { sessionId: 's1' });
        } catch (error) {
            message = error instanceof Error ? error.message : String(error);
        }
        expect(message).toContain("not in the catalog");
    }

    @Test('enforces the tool call budget')
    async callBudget() {
        let message = '';
        try {
            await runtime({ maxCalls: 1 }).run(`
                await tools.call('read_file', {});
                await tools.call('read_file', {});
            `, { sessionId: 's1' });
        } catch (error) {
            message = error instanceof Error ? error.message : String(error);
        }
        expect(message).toContain('tool call limit');
    }

    @Test('times out synchronous loops and pending async work')
    async timeouts() {
        await expect(runtime({ timeoutMs: 50 }).run('while (true) {}', { sessionId: 's1' })).rejects.toThrow(/timed out/);
        await expect(runtime({ timeoutMs: 50 }).run('await new Promise(() => {});', { sessionId: 's1' })).rejects.toThrow(/timed out/);
    }

    @Test('has no process or require globals and captures logs')
    async sandboxGlobals() {
        const result = await runtime().run(`
            console.log('hello', 42);
            return { process: typeof process, require: typeof require };
        `, { sessionId: 's1' });
        expect(result.result).toEqual({ process: 'undefined', require: 'undefined' });
        expect(result.logs).toEqual(['hello 42']);
    }

    @Test('truncates large output')
    async outputCap() {
        const result = await runtime({ maxOutputChars: 20 }).run("return 'x'.repeat(100);", { sessionId: 's1' });
        expect(String(result.result)).toContain('truncated');
        expect(String(result.result).length).toBeLessThan(80);
    }

    @Test('rejects an already-aborted signal')
    async aborted() {
        const controller = new AbortController();
        controller.abort();
        await expect(runtime().run('return 1;', { sessionId: 's1', signal: controller.signal }))
            .rejects.toThrow(/cancel/i);
    }
}

@Suite('code mode tool')
export class CodeModeToolTest {
    private registry() {
        const seen: any[] = [];
        return {
            seen,
            getCallableToolDefinitions: () => definitions(),
            invoke: async (name: string, input: any) => {
                seen.push([name, input]);
                return { name, input };
            }
        } as any;
    }

    @Test('is disabled unless the workspace opts in')
    async disabled() {
        const tool = new CodeModeTool(this.registry(), { codeExecution: { codeMode: {} } } as any);
        await expect(tool.invoke({ code: 'return 1;' }, { sessionId: 's1', memory: {} as any } as any))
            .rejects.toThrow(/disabled/i);
    }

    @Test('runs through the registry catalog when enabled')
    async enabled() {
        const registry = this.registry();
        const jobs: any[] = [];
        const tool = new CodeModeTool(
            registry,
            { codeExecution: { codeMode: { enabled: true } } } as any,
            { put: async (record: any) => { jobs.push(record); } } as any
        );
        const result = await tool.invoke(
            { code: "return await tools.call('read_file', { path: 'a.txt' });" },
            { sessionId: 's1', memory: {} as any, workspace: '/ws' } as any
        );
        expect(result.ok).toEqual(true);
        expect(result.calls).toEqual(1);
        expect(registry.seen).toEqual([['read_file', { path: 'a.txt' }]]);
        expect(jobs.map(job => job.status)).toEqual(['running', 'completed']);
        expect(jobs[0].input.code).toContain('read_file');
        expect(jobs[1].input.code).toContain('read_file');
        expect(jobs[1].result.toolCalls).toEqual(1);
        expect(jobs[1].jobId).toBeUndefined();
    }

    @Test('records failures durably with the original input')
    async recordsFailure() {
        const jobs: any[] = [];
        const tool = new CodeModeTool(
            this.registry(),
            { codeExecution: { codeMode: { enabled: true } } } as any,
            { put: async (record: any) => { jobs.push(record); } } as any
        );
        await expect(tool.invoke(
            { code: "throw new Error('boom');" },
            { sessionId: 's1', memory: {} as any, workspace: '/ws' } as any
        )).rejects.toThrow('boom');
        expect(jobs.map(job => job.status)).toEqual(['running', 'failed']);
        expect(jobs[1].error).toContain('boom');
        expect(jobs[1].input.code).toContain('boom');
    }
}
