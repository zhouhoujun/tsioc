import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { ApplicationContext, UuidGenerator } from '@tsdi/core';
import { ToolRegistry } from '../tools/ToolRegistry';
import { AgentToolDefinition } from '../tools/AgentTool';
import { ToolSchemaValidator } from './ToolSchemaValidator';
import { RateLimitManager } from './RateLimitManager';
import { OutputGuard } from './OutputGuard';
import { AgentToolExecutionReceipt, AgentToolFailedEvent, AgentToolCompletedEvent, AgentToolLspDiagnostic, AgentToolSkippedEvent } from '../runtime/AgentEvents';
import { summarizeToolDisplayText } from '../tools/ToolSummary';
import { toolDiffPreview } from '../tools/ToolDiffPreview';
import { AuditSink, AgentAuditRecord } from './AuditSink';
import { SandboxExecutor, SandboxPolicy } from './SandboxExecutor';
import { SandboxMode } from './sandbox-exec';
import { isSandboxDenial } from './sandbox-escalation';
import { AgentTelemetry } from './AgentTelemetry';
import { AGENT_TELEMETRY } from '../tokens';
import { CANCELLED_MESSAGE } from './cancellation';
import { RepeatReadOnlyCallCache } from '../runtime/tool-repeat-cache';
import { isWorkspaceMutatingTool } from '../project/workspace-trust';
import { resolveToolSandboxState } from './ToolSandboxPolicy';
import { AgentClock, AGENT_CLOCK } from '../runtime/Clock';

export interface ToolExecutionRequest {
    sessionId: string;
    principalId?: string;
    workspace?: string;
    /** Aborted when the owning turn is cancelled; forwarded to the tool. */
    signal?: AbortSignal;
    toolCall: { id: string; name: string; input?: any };
    definition: AgentToolDefinition;
    executionMode: 'sequential' | 'parallel';
    inputSummary?: string;
    baseReceipt?: AgentToolExecutionReceipt;
    /** Turn-scoped cache for identical read-only calls (see RepeatReadOnlyCallCache). */
    repeatCache?: RepeatReadOnlyCallCache;
    /** Effective OS sandbox mode for this session (default workspace). */
    sandboxMode?: SandboxMode;
    /** One-shot approval hook used when the sandbox denies a command. */
    escalateSandbox?: (error: Error) => Promise<boolean>;
}

export interface ToolExecutionOutcome {
    output?: unknown;
    redactedOutput?: unknown;
    receipt: AgentToolExecutionReceipt;
    error?: Error;
    attempts: number;
}

@Injectable()
export class ToolExecutionCoordinator {
    constructor(
        private toolRegistry: ToolRegistry,
        private validator: ToolSchemaValidator,
        private rateLimitManager: RateLimitManager,
        private outputGuard: OutputGuard,
        @Inject(ApplicationContext) private app: ApplicationContext,
        private uuid: UuidGenerator,
        @Optional() private auditSink?: AuditSink,
        @Optional() private sandboxExecutor?: SandboxExecutor,
        @Optional() @Inject(AGENT_CLOCK, { defaultValue: null }) private clock?: AgentClock,
        @Optional() @Inject(AGENT_TELEMETRY) private telemetry?: AgentTelemetry
    ) {
    }

    async execute(request: ToolExecutionRequest): Promise<ToolExecutionOutcome> {
        const sandboxState = this.resolveSandboxState(request);
        const baseReceipt: AgentToolExecutionReceipt = request.baseReceipt ?? {
            receiptId: this.uuid.generate(),
            toolCallId: request.toolCall.id,
            toolName: request.toolCall.name,
            executionMode: request.executionMode,
            status: 'running',
            inputSummary: request.inputSummary
        };
        const definition = request.definition;
        const span = this.telemetry?.startSpan(`tool.${definition.name}`, { tool: definition.name, sessionId: request.sessionId });
        const policy = definition.execution;
        const retryPolicy = policy?.retryPolicy;
        const maxRetries = Math.max(retryPolicy?.maxRetries ?? 0, 0);
        const delayMs = Math.max(retryPolicy?.delayMs ?? 0, 0);
        const backoffMultiplier = retryPolicy?.backoffMultiplier ?? 1;

        const repeated = await this.reuseRepeatReadOnlyCall(request, baseReceipt);
        if (repeated) {
            span?.end('ok', { cached: true });
            return repeated;
        }

        let lastError: Error | undefined;
        for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
            const startedAt = this.clock?.now() ?? Date.now();
            try {
                this.validator.validateOrThrow(definition.inputSchema, request.toolCall.input, `Tool "${definition.name}" input`);
                this.ensureAuthorized(definition, request.principalId);
                this.rateLimitManager.checkToolLimitOrThrow(definition.name, request.sessionId, policy?.rateLimit);
                const rawOutput = await this.invokeWithTimeout(request, policy?.timeoutMs);
                this.validator.validateOrThrow(definition.outputSchema, rawOutput, `Tool "${definition.name}" output`);
                const redactedOutput = this.outputGuard.redact(rawOutput, policy?.redactOutput !== false);
                const completedReceipt: AgentToolExecutionReceipt = {
                    ...baseReceipt,
                    status: 'success',
                    durationMs: Math.max(0, (this.clock?.now() ?? Date.now()) - startedAt),
                    outputSummary: this.summarize(definition.name, redactedOutput),
                    ...toolDiffPreview(definition.name, redactedOutput),
                    attemptCount: attempt,
                    lspDiagnostics: extractLspDiagnostics(rawOutput)
                };
                this.rememberReadOnlyResult(request, rawOutput, redactedOutput, completedReceipt);
                await this.publishAudit({
                    id: completedReceipt.receiptId,
                    sessionId: request.sessionId,
                    principalId: request.principalId,
                    toolName: definition.name,
                    toolCallId: request.toolCall.id,
                    status: 'success',
                    inputSummary: request.inputSummary,
                    outputSummary: completedReceipt.outputSummary,
                    durationMs: completedReceipt.durationMs,
                    attemptCount: attempt,
                    createdAt: this.clock?.now() ?? Date.now(),
                    metadata: {
                        executionMode: request.executionMode,
                        sandboxCapability: sandboxState.capability,
                        sandboxApplied: sandboxState.applied,
                        sandboxSupported: sandboxState.supported
                    }
                });
                await this.app.publishEvent(new AgentToolCompletedEvent(this, request.sessionId, definition.name, redactedOutput, completedReceipt));
                span?.end('ok');
                return {
                    output: rawOutput,
                    redactedOutput,
                    receipt: completedReceipt,
                    attempts: attempt
                };
            } catch (error) {
                lastError = error instanceof Error ? error : new Error(String(error));
                // A sandbox denial is not a tool bug: ask the host for a
                // one-shot full-access escalation, then retry exactly once.
                if (request.sandboxMode && request.sandboxMode !== 'off'
                    && request.escalateSandbox && isSandboxDenial(lastError)
                    && await request.escalateSandbox(lastError)) {
                    return this.execute({ ...request, sandboxMode: 'off', escalateSandbox: undefined });
                }
                // A cancelled turn must never re-run a tool the user just
                // interrupted, so an aborted signal makes the error terminal.
                const shouldRetry = attempt <= maxRetries && !request.signal?.aborted && this.isRetryable(lastError);
                if (shouldRetry) {
                    await this.sleep(delayMs * Math.max(1, Math.pow(backoffMultiplier, attempt - 1)));
                    continue;
                }
                const failedReceipt: AgentToolExecutionReceipt = {
                    ...baseReceipt,
                    status: 'error',
                    durationMs: Math.max(0, (this.clock?.now() ?? Date.now()) - startedAt),
                    error: lastError.message,
                    attemptCount: attempt
                };
                await this.publishAudit({
                    id: failedReceipt.receiptId,
                    sessionId: request.sessionId,
                    principalId: request.principalId,
                    toolName: definition.name,
                    toolCallId: request.toolCall.id,
                    status: 'error',
                    inputSummary: request.inputSummary,
                    error: lastError.message,
                    durationMs: failedReceipt.durationMs,
                    attemptCount: attempt,
                    createdAt: this.clock?.now() ?? Date.now(),
                    metadata: {
                        executionMode: request.executionMode,
                        sandboxCapability: sandboxState.capability,
                        sandboxApplied: sandboxState.applied,
                        sandboxSupported: sandboxState.supported
                    }
                });
                await this.app.publishEvent(new AgentToolFailedEvent(this, request.sessionId, definition.name, lastError, failedReceipt));
                span?.end('error', { error: lastError.message });
                return {
                    receipt: failedReceipt,
                    error: lastError,
                    attempts: attempt
                };
            }
        }

        const fallbackError = lastError ?? new Error(`Tool "${definition.name}" failed.`);
        span?.end('error', { error: fallbackError.message });
        return {
            receipt: {
                ...baseReceipt,
                status: 'error',
                error: fallbackError.message,
                attemptCount: maxRetries + 1
            },
            error: fallbackError,
            attempts: maxRetries + 1
        };
    }

    /**
     * Answer an identical read-only call from this turn's cache.
     *
     * Repeated directory listings and re-reads are pure budget burn: the model
     * already has the result. Calls that can change the workspace clear the cache
     * first, so a read after an edit or a command still reaches the tool.
     */
    private async reuseRepeatReadOnlyCall(
        request: ToolExecutionRequest,
        baseReceipt: AgentToolExecutionReceipt
    ): Promise<ToolExecutionOutcome | undefined> {
        const cache = request.repeatCache;
        if (!cache) {
            return undefined;
        }
        if (!RepeatReadOnlyCallCache.isCacheable(request.definition)) {
            if (isWorkspaceMutatingTool(request.definition)) {
                cache.clear();
            }
            return undefined;
        }
        const cached = cache.lookup(request.toolCall.name, request.toolCall.input);
        if (!cached) {
            return undefined;
        }
        const receipt: AgentToolExecutionReceipt = {
            ...baseReceipt,
            status: 'skipped',
            durationMs: 0,
            outputSummary: cached.outputSummary,
            attemptCount: cached.attempts
        };
        await this.app.publishEvent(new AgentToolSkippedEvent(
            this,
            request.sessionId,
            request.toolCall.name,
            'Repeated identical read-only call; reused the earlier result.',
            receipt
        ));
        return {
            output: cached.output,
            redactedOutput: cached.redactedOutput,
            receipt,
            attempts: cached.attempts
        };
    }

    /** Keep a successful read-only result so an identical repeat can reuse it. */
    private rememberReadOnlyResult(
        request: ToolExecutionRequest,
        rawOutput: unknown,
        redactedOutput: unknown,
        receipt: AgentToolExecutionReceipt
    ): void {
        if (!request.repeatCache || !RepeatReadOnlyCallCache.isCacheable(request.definition)) {
            return;
        }
        request.repeatCache.remember(request.toolCall.name, request.toolCall.input, {
            output: rawOutput,
            redactedOutput,
            outputSummary: receipt.outputSummary,
            attempts: receipt.attemptCount ?? 1
        });
    }

    private async invokeWithTimeout(request: ToolExecutionRequest, timeoutMs?: number): Promise<unknown> {
        const sandboxPolicy = this.resolveSandboxState(request).policy;
        if (sandboxPolicy?.osSandbox && sandboxPolicy.enabled && this.sandboxExecutor?.isSupported()) {
            const command = typeof request.toolCall.input?.command === 'string' ? request.toolCall.input.command : '';
            if (command.trim()) {
                const result = await this.raceInvocation(
                    request,
                    this.sandboxExecutor.execute(command, [], {
                        policy: sandboxPolicy,
                        timeoutMs,
                        // Esc must stop a sandboxed command too.
                        signal: request.signal
                    }),
                    // The executor enforces `timeoutMs` itself; only the abort
                    // needs a second guard here.
                    undefined
                );
                return result;
            }
        }
        if (sandboxPolicy?.enabled && this.sandboxExecutor?.isSupported()) {
            return this.invokeInSandbox(request, sandboxPolicy, timeoutMs);
        }

        const invokePromise = this.toolRegistry.invoke(
            request.toolCall.name,
            request.toolCall.input,
            request.sessionId,
            request.principalId,
            request.workspace,
            request.signal,
            request.sandboxMode
        );
        return this.raceInvocation(request, invokePromise, timeoutMs);
    }

    private resolveSandboxPolicy(request: ToolExecutionRequest): SandboxPolicy | null {
        return this.resolveSandboxState(request).policy ?? null;
    }

    isSandboxExecutionSupported(): boolean {
        return !!this.sandboxExecutor?.isSupported();
    }

    private resolveSandboxState(request: ToolExecutionRequest) {
        const state = resolveToolSandboxState(
            request.definition,
            request.workspace,
            this.isSandboxExecutionSupported()
        );
        if (!request.sandboxMode || !state.policy) {
            return state;
        }
        // The runtime owns the effective mode (session override, policy chain,
        // or the secure workspace default). Without this merge the mode only
        // decorated receipts and never reached the executor.
        return {
            ...state,
            policy: { ...state.policy, osSandbox: request.sandboxMode }
        };
    }

    private async invokeInSandbox(
        request: ToolExecutionRequest,
        policy: SandboxPolicy,
        timeoutMs?: number
    ): Promise<unknown> {
        const invokePromise = this.toolRegistry.invoke(
            request.toolCall.name,
            request.toolCall.input,
            request.sessionId,
            request.principalId,
            request.workspace,
            request.signal,
            request.sandboxMode
        );
        return this.raceInvocation(request, invokePromise, timeoutMs);
    }

    /**
     * Settle a tool call on the earliest of: the tool finishing, its timeout, or
     * the user interrupting the turn.
     *
     * Esc must end the turn even when a tool ignores the abort signal: network
     * clients, browser sessions and third-party SDKs have no cancellation hook,
     * so without this guard the turn would keep waiting for them. Tools that do
     * honour the signal (child processes, sandboxes, execute_code) still stop
     * their own work; the rest are abandoned, which is what pressing Esc asks
     * for.
     */
    private raceInvocation<T>(request: ToolExecutionRequest, invocation: Promise<T>, timeoutMs?: number): Promise<T> {
        const signal = request.signal;
        const hasTimeout = !!timeoutMs && timeoutMs > 0;
        if (!hasTimeout && !signal) {
            return invocation;
        }
        const guards: Promise<never>[] = [];
        let timer: ReturnType<typeof setTimeout> | undefined;
        let onAbort: (() => void) | undefined;
        if (hasTimeout) {
            guards.push(new Promise<never>((_, reject) => {
                timer = setTimeout(
                    () => reject(new Error(`Tool "${request.toolCall.name}" timed out after ${timeoutMs}ms.`)),
                    timeoutMs
                );
            }));
        }
        if (signal) {
            guards.push(new Promise<never>((_, reject) => {
                if (signal.aborted) {
                    reject(new Error(CANCELLED_MESSAGE));
                    return;
                }
                onAbort = () => reject(new Error(CANCELLED_MESSAGE));
                signal.addEventListener('abort', onAbort, { once: true });
            }));
        }
        return Promise.race([invocation, ...guards]).finally(() => {
            if (timer) {
                clearTimeout(timer);
            }
            if (onAbort) {
                signal?.removeEventListener('abort', onAbort);
            }
        });
    }

    private isRetryable(error: Error): boolean {
        const message = error.message.toLowerCase();
        return !message.includes('validation failed')
            && !message.includes('rate limit exceeded')
            && !message.includes('authorization failed');
    }

    private ensureAuthorized(definition: AgentToolDefinition, principalId?: string): void {
        const policy = definition.execution?.authorization;
        if (!policy) {
            return;
        }
        if (!principalId) {
            if (policy.allowAnonymous || policy.allowLocalAnonymous) {
                return;
            }
            throw new Error(`Tool "${definition.name}" authorization failed: principal is required.`);
        }
        if (policy.allowLocalAnonymous && principalId === 'gateway-local') {
            return;
        }
        if (policy.requiredPrincipals?.length && !policy.requiredPrincipals.includes(principalId)) {
            throw new Error(`Tool "${definition.name}" authorization failed for principal "${principalId}".`);
        }
    }

    private summarize(toolName: string, value: unknown): string | undefined {
        return summarizeToolDisplayText(toolName, value, 'output');
    }

    private async publishAudit(record: AgentAuditRecord): Promise<void> {
        if (!this.auditSink) {
            return;
        }
        try {
            await this.auditSink.append(record);
        } catch {
            return;
        }
    }

    private async sleep(delayMs: number): Promise<void> {
        if (delayMs <= 0) {
            return;
        }
        if (this.clock) {
            await this.clock.sleep(delayMs);
            return;
        }
        await new Promise(resolve => setTimeout(resolve, delayMs));
    }
}

export function extractLspDiagnostics(output: unknown): AgentToolLspDiagnostic[] | undefined {
    if (!output || typeof output !== 'object') {
        return undefined;
    }
    const value = output as Record<string, unknown>;
    const raw = value.lspDiagnostics;
    if (raw === undefined || raw === null) {
        return undefined;
    }
    if (Array.isArray(raw)) {
        const diagnostics: AgentToolLspDiagnostic[] = [];
        for (const item of raw) {
            if (!item || typeof item !== 'object') {
                continue;
            }
            const diagnostic = item as Record<string, unknown>;
            const nestedDiagnostics = Array.isArray(diagnostic.diagnostics) ? diagnostic.diagnostics as unknown[] : undefined;
            if (typeof diagnostic.message !== 'string' && !nestedDiagnostics) {
                continue;
            }
            if (nestedDiagnostics) {
                // apply_patch shape: { path, diagnostics: [...] }
                for (const nested of nestedDiagnostics) {
                    const parsed = parseLspDiagnostic(nested, diagnostic.path);
                    if (parsed) {
                        diagnostics.push(parsed);
                    }
                }
            } else {
                // write_file / edit_file shape: { message, severity, ... }
                const parsed = parseLspDiagnostic(item, undefined);
                if (parsed) {
                    diagnostics.push(parsed);
                }
            }
        }
        return diagnostics.length ? diagnostics : undefined;
    }
    return undefined;
}

function parseLspDiagnostic(item: unknown, pathHint?: unknown): AgentToolLspDiagnostic | null {
    if (!item || typeof item !== 'object') {
        return null;
    }
    const diagnostic = item as Record<string, unknown>;
    if (typeof diagnostic.message !== 'string') {
        return null;
    }
    return {
        path: typeof diagnostic.path === 'string' ? diagnostic.path : (typeof pathHint === 'string' ? pathHint : undefined),
        message: diagnostic.message,
        severity: typeof diagnostic.severity === 'number' ? diagnostic.severity : undefined,
        code: typeof diagnostic.code === 'string' || typeof diagnostic.code === 'number' ? diagnostic.code : undefined,
        source: typeof diagnostic.source === 'string' ? diagnostic.source : undefined,
        startLine: typeof diagnostic.startLine === 'number' ? diagnostic.startLine : undefined,
        endLine: typeof diagnostic.endLine === 'number' ? diagnostic.endLine : undefined
    };
}
