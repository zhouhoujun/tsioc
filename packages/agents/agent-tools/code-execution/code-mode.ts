import { createContext, Script } from 'node:vm';
import { CANCELLED_MESSAGE, type AgentToolDefinition, type SandboxMode } from '@tsdi/agent';

/** Options controlling what a Code Mode program may call. */
export interface CodeModeOptions {
    enabled?: boolean;
    /** Allow tools that are not marked read-only. Defaults to false. */
    allowSideEffects?: boolean;
    /** Explicit allowlist of tool names (intersected with the catalog). */
    allowedTools?: string[];
    /** Maximum number of tool calls in one program. Defaults to 50. */
    maxCalls?: number;
    /** Wall-clock timeout for the program. Defaults to 30000ms. */
    timeoutMs?: number;
    /** Maximum returned/log output characters. Defaults to 20000. */
    maxOutputChars?: number;
}

export interface CodeModeCatalogEntry {
    name: string;
    description: string;
    inputSchema?: Record<string, any>;
    readOnly: boolean;
}

export interface CodeModeRunOptions {
    sessionId: string;
    workspace?: string;
    principalId?: string;
    sandboxMode?: SandboxMode;
    signal?: AbortSignal;
}

export interface CodeModeRunResult {
    result: unknown;
    logs: string[];
    calls: number;
    durationMs: number;
}

const DEFAULT_MAX_CALLS = 50;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_OUTPUT_CHARS = 20_000;
const MAX_LOG_LINES = 100;

/** Catalog derived from the live tool registry; hides write tools by default. */
export class CodeModeCatalog {
    private readonly entriesByName = new Map<string, CodeModeCatalogEntry>();

    constructor(definitions: AgentToolDefinition[], options?: CodeModeOptions) {
        const allowSideEffects = options?.allowSideEffects === true;
        const allowed = options?.allowedTools?.length ? new Set(options.allowedTools) : undefined;
        for (const definition of definitions ?? []) {
            const name = String(definition?.name || '').trim();
            if (!name || name === 'code_mode' || this.entriesByName.has(name)) {
                continue;
            }
            const readOnly = definition.execution?.readOnly === true;
            if (!readOnly && !allowSideEffects) {
                continue;
            }
            if (allowed && !allowed.has(name)) {
                continue;
            }
            this.entriesByName.set(name, {
                name,
                description: String(definition.description || ''),
                inputSchema: definition.inputSchema,
                readOnly
            });
        }
    }

    has(name: string): boolean {
        return this.entriesByName.has(name);
    }

    list(): CodeModeCatalogEntry[] {
        return [...this.entriesByName.values()];
    }
}

/**
 * Restricted JS program executor.
 *
 * The program only sees `tools` and a captured `console`; `require`, `process`
 * and filesystem globals are absent, and dynamic code generation is disabled in
 * the VM context. Tool calls still go through the host registry, so the normal
 * sandbox/permission/approval path applies to every call.
 */
export class CodeModeRuntime {
    constructor(
        private readonly catalog: CodeModeCatalog,
        private readonly invokeTool: (name: string, input: any) => Promise<any>,
        private readonly options?: CodeModeOptions
    ) {
    }

    async run(code: string, runOptions: CodeModeRunOptions): Promise<CodeModeRunResult> {
        if (runOptions.signal?.aborted) {
            throw new Error(CANCELLED_MESSAGE);
        }
        const startedAt = Date.now();
        const timeoutMs = positive(this.options?.timeoutMs, DEFAULT_TIMEOUT_MS);
        const maxCalls = positive(this.options?.maxCalls, DEFAULT_MAX_CALLS);
        const maxOutputChars = positive(this.options?.maxOutputChars, DEFAULT_MAX_OUTPUT_CHARS);
        let aborted = false;
        let calls = 0;
        const logs: string[] = [];

        const callTool = async (name: string, input: any): Promise<any> => {
            if (aborted) {
                throw new Error(CANCELLED_MESSAGE);
            }
            const toolName = String(name || '').trim();
            if (!this.catalog.has(toolName)) {
                throw new Error(`Code Mode: tool '${toolName}' is not in the catalog`);
            }
            calls += 1;
            if (calls > maxCalls) {
                throw new Error(`Code Mode: tool call limit (${maxCalls}) exceeded`);
            }
            return this.invokeTool(toolName, input);
        };

        const capture = (...args: unknown[]): void => {
            if (logs.length >= MAX_LOG_LINES) {
                return;
            }
            logs.push(args.map(value => typeof value === 'string' ? value : safeStringify(value)).join(' ').slice(0, maxOutputChars));
        };
        const consoleProxy = Object.freeze({ log: capture, info: capture, warn: capture, error: capture });
        const tools = buildToolSurface(this.catalog, callTool);

        const context = createContext({ tools, console: consoleProxy }, {
            name: 'code-mode',
            codeGeneration: { strings: false, wasm: false }
        });
        const script = new Script(`(async () => {\n${String(code ?? '')}\n})()`, { filename: 'code-mode.js' });
        let timer: ReturnType<typeof setTimeout> | undefined;
        let onAbort: (() => void) | undefined;
        try {
            const execution = script.runInContext(context, { timeout: timeoutMs }) as Promise<unknown>;
            const result = await Promise.race([
                execution,
                new Promise<never>((_resolve, reject) => {
                    timer = setTimeout(() => {
                        aborted = true;
                        reject(new Error(`Code Mode timed out after ${timeoutMs}ms`));
                    }, timeoutMs);
                    timer.unref?.();
                    if (runOptions.signal) {
                        onAbort = () => {
                            aborted = true;
                            reject(new Error(CANCELLED_MESSAGE));
                        };
                        runOptions.signal.addEventListener('abort', onAbort, { once: true });
                    }
                })
            ]);
            return {
                result: limit(result, maxOutputChars),
                logs,
                calls,
                durationMs: Date.now() - startedAt
            };
        } finally {
            if (timer) {
                clearTimeout(timer);
            }
            if (onAbort) {
                runOptions.signal?.removeEventListener('abort', onAbort);
            }
        }
    }
}

function buildToolSurface(
    catalog: CodeModeCatalog,
    callTool: (name: string, input: any) => Promise<any>
): Record<string, any> {
    const tools: Record<string, any> = Object.create(null);
    tools.call = callTool;
    for (const entry of catalog.list()) {
        const alias = entry.name.replace(/[^A-Za-z0-9_$]/g, '_');
        if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(alias) || alias === 'call' || tools[alias]) {
            continue;
        }
        tools[alias] = (input: any) => callTool(entry.name, input);
    }
    return Object.freeze(tools);
}

function positive(value: number | undefined, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function safeStringify(value: unknown): string {
    try {
        return JSON.stringify(value);
    } catch {
        return String(value);
    }
}

function limit(value: unknown, maxChars: number): unknown {
    if (typeof value === 'string') {
        return value.length > maxChars ? `${value.slice(0, maxChars)}\n… [truncated]` : value;
    }
    if (value === undefined) {
        return null;
    }
    const serialized = safeStringify(value);
    if (serialized.length <= maxChars) {
        return value;
    }
    return `${serialized.slice(0, maxChars)}\n… [truncated]`;
}
