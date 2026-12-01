import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { AgentTool, AgentToolContext, ToolRegistry } from '@tsdi/agent';
import { AGENT_TOOLS_OPTIONS } from '../src/tokens';
import type { AgentToolsOptions } from '../src/options';
import { CodeModeCatalog, CodeModeRuntime } from './code-mode';

/**
 * Opt-in Code Mode tool: runs a restricted JS program that orchestrates the
 * live read-only tool catalog. Disabled unless
 * `codeExecution.codeMode.enabled` is set; each tool call still flows through
 * the registry, so permissions/sandbox/approval apply normally.
 */
@Injectable()
export class CodeModeTool implements AgentTool {
    name = 'code_mode';
    description = 'Run a restricted JavaScript program that orchestrates allowlisted read-only tools through `tools.<name>(input)` or `tools.call(name, input)`. No filesystem, process or require globals are exposed.';
    inputSchema = {
        type: 'object',
        properties: {
            code: { type: 'string', description: 'JavaScript program body. Use `return` for the result.' },
            timeoutMs: { type: 'number', description: 'Optional wall-clock timeout in milliseconds.' }
        },
        required: ['code']
    };
    toolset = 'code_execution';
    source = 'local' as const;
    execution = { readOnly: false, sideEffect: true, requiresSequential: true };
    activation = { kind: 'deferred' as const, scope: 'session' as const };
    tags = ['code_mode', 'orchestration'];

    constructor(
        @Optional() @Inject(ToolRegistry) private readonly registry?: ToolRegistry | null,
        @Optional() @Inject(AGENT_TOOLS_OPTIONS) private readonly options?: AgentToolsOptions | null
    ) {
    }

    async invoke(input: any, context: AgentToolContext): Promise<any> {
        const config = this.options?.codeExecution?.codeMode;
        if (!config?.enabled) {
            throw new Error('Code Mode is disabled. Enable codeExecution.codeMode.enabled for this workspace.');
        }
        const code = typeof input?.code === 'string' ? input.code : '';
        if (!code.trim()) {
            throw new Error('Invalid code_mode code: must be a non-empty string.');
        }
        if (!this.registry) {
            throw new Error('Code Mode requires a tool registry.');
        }
        const definitions = this.registry.getCallableToolDefinitions?.(context.sessionId) ?? [];
        const catalog = new CodeModeCatalog(definitions, config);
        if (!catalog.list().length) {
            throw new Error('Code Mode has no callable tools in the current catalog.');
        }
        const timeoutMs = typeof input?.timeoutMs === 'number' && input.timeoutMs > 0 ? input.timeoutMs : config.timeoutMs;
        const runtime = new CodeModeRuntime(
            catalog,
            (name, args) => this.registry!.invoke(name, args, context.sessionId, context.principalId, context.workspace, context.signal, context.sandboxMode),
            { ...config, timeoutMs }
        );
        const result = await runtime.run(code, {
            sessionId: context.sessionId,
            workspace: context.workspace,
            principalId: context.principalId,
            sandboxMode: context.sandboxMode,
            signal: context.signal
        });
        return { ok: true, ...result };
    }
}
