import type { AgentMessage } from './AgentMessage';
import type { AgentToolDefinition } from '../tools/AgentTool';
import type { ToolLoopDetector } from '../tools/ToolLoopDetector';
import type { TurnExecutionContext } from './TurnExecutionContext';
import type { AgentToolExecutionReceipt } from './AgentEvents';
import { AgentToolInvokedEvent } from './AgentEvents';
import { runToolPreflight } from './ToolInvocationPreflight';
import { executeToolInvocation } from './ToolExecutionRunner';
import { resolveSessionToolSandboxState, decorateToolSandboxReceipt } from '../harness/ToolSandboxPolicy';
import { effectiveSandboxMode } from '../harness/sandbox-mode';
import { isWorkspaceMutatingTool, resolveWorkspaceTrustApproval } from '../project/workspace-trust';
import { buildDelegationQualityNote } from './DelegationMode';

export interface ToolInvocationResult {
    toolCall: { id: string; name: string; input?: any };
    content: string;
    metadata: Record<string, any>;
    receipt: AgentToolExecutionReceipt;
    error?: Error;
    /** G29: raw (pre-stringification) tool output for the delegation quality gate (coding_task only). */
    structuredOutput?: any;
}

export interface ToolInvocationHost {
    source: any;
    options: any;
    toolRegistry: any;
    app: any;
    toolApprovalManager?: any;
    toolExecutionCoordinator?: any;
    fileAdapter?: any;
    memory: any;
    uuid: any;
    workspaceTrust?: any;
    turnAbortScopes: any;
    toolLifecycleController: any;
    verificationController: any;
    snapshots: any;
    modes: any;
    hooks: any;
    resolveDelegationMode(sessionId: string, turnContext?: TurnExecutionContext): any;
    checkArchetypeToolGate(sessionId: string, definition: AgentToolDefinition, input: Record<string, any>): string | undefined;
    throwIfTurnCancelled(sessionId: string): void;
    now(): number;
    trackPlanProgress(sessionId: string, turnContext: TurnExecutionContext, toolName: string, output: unknown): void;
    pushToolCompensation(sessionId: string, toolName: string, toolCallId: string, captured: unknown): void;
}

/**
 * Tool invocation lifecycle for a single call: preflight, sandbox/approval
 * resolution, execution, evidence recording and delegation quality gating.
 */
export class ToolInvocationController {
    constructor(private readonly host: ToolInvocationHost) { }

    async invokeSingleTool(
        sessionId: string,
        toolCall: { id: string; name: string; input?: any },
        loopDetector: ToolLoopDetector,
        executionMode: 'sequential' | 'parallel',
        callableTools: AgentToolDefinition[],
        turnContext: TurnExecutionContext,
        persistMessage = true
    ): Promise<Error | undefined> {
        const result = await this.performToolInvocation(sessionId, toolCall, loopDetector, executionMode, callableTools, turnContext);
        this.recordToolEvidence(turnContext, result.receipt, result.error);
        this.maybeApplyDelegationQualityGate(sessionId, result, turnContext);
        if (persistMessage) {
            await this.host.toolLifecycleController.finalize(sessionId, result);
        }
        return result.error;
    }

    /**
     * G29: in proactive delegation mode, a coding_task that ended with a
     * failed action or incomplete delivery sets a transient quality note that
     * the next model request injects as a system message (delegate the
     * remaining work to sub-agents). The note is consumed exactly once.
     */
    maybeApplyDelegationQualityGate(
        sessionId: string,
        result: ToolInvocationResult,
        turnContext: TurnExecutionContext
    ): void {
        if (this.host.resolveDelegationMode(sessionId, turnContext) !== 'proactive') {
            return;
        }
        if (result.toolCall.name !== 'coding_task') {
            return;
        }
        const note = buildDelegationQualityNote(result.error, result.structuredOutput);
        if (note && turnContext && !turnContext.delegationQualityNote) {
            turnContext.delegationQualityNote = note;
        }
    }

    recordToolEvidence(turnContext: TurnExecutionContext, receipt: any, error?: Error): void {
        const definition = this.host.toolRegistry?.getTool?.(receipt.toolName);
        turnContext.evidenceLedger?.record({
            toolName: receipt.toolName,
            status: receipt.status === 'running' ? 'success' : receipt.status,
            readOnly: definition?.execution?.readOnly === true,
            inputSummary: receipt.inputSummary,
            outputSummary: receipt.outputSummary,
            durationMs: receipt.durationMs,
            error: receipt.error ?? error?.message,
            lspDiagnostics: receipt.lspDiagnostics
        });
    }

    async performToolInvocation(
        sessionId: string,
        toolCall: { id: string; name: string; input?: any },
        loopDetector: ToolLoopDetector,
        executionMode: 'sequential' | 'parallel',
        callableTools: AgentToolDefinition[],
        turnContext: TurnExecutionContext
    ): Promise<ToolInvocationResult> {
        const host = this.host;
        const preflight = await runToolPreflight({
            fail: (call: any, input: any, summary: any, receipt: any, error: any, skip: any) => host.toolLifecycleController.failed(call, input, summary, receipt, error, skip),
            getDefinition: (name: string, id?: string) => host.toolRegistry.getToolDefinition(name, id),
            checkArchetypeGate: (id: string, definition: AgentToolDefinition, input: Record<string, any>) => host.checkArchetypeToolGate(id, definition, input),
            ensureActivation: (id: string, definition: AgentToolDefinition) => host.toolLifecycleController.ensureActivation(id, definition),
            resolveSandbox: (definition: AgentToolDefinition, workspace: string | undefined, supported: boolean, mode: any) => resolveSessionToolSandboxState(definition, workspace, supported, mode),
            decorateSandbox: (receipt: any, state: any) => decorateToolSandboxReceipt(receipt, state),
            supportsSandbox: () => !!host.toolExecutionCoordinator?.isSandboxExecutionSupported(),
            sessionSandboxMode: (id?: string) => id ? effectiveSandboxMode(host.modes.sandboxMode(id), host.options) : undefined,
            trust: host.workspaceTrust ?? undefined,
            isWorkspaceMutating: (definition: AgentToolDefinition) => isWorkspaceMutatingTool(definition),
            resolveTrust: (input: any) => resolveWorkspaceTrustApproval(input),
            approvalManager: host.toolApprovalManager,
            runHooks: (stage: any, id: string, context: any) => host.hooks.run(stage, id, context),
            isAborted: (id: string) => host.turnAbortScopes.isAborted(id),
            throwIfCancelled: (id: string) => host.throwIfTurnCancelled(id),
            uuid: () => host.uuid.generate()
        }, sessionId, toolCall, loopDetector, executionMode, callableTools, turnContext);
        if (preflight.failed) {
            return preflight.failed;
        }
        let { toolCallInput, inputSummary, baseReceipt } = preflight as any;
        const { definition, sandboxState } = preflight as any;
        let sandboxReceipt = preflight.sandboxReceipt as any;
        void baseReceipt; void sandboxState;

        await host.app.publishEvent(new AgentToolInvokedEvent(host.source, sessionId, toolCall.name, toolCallInput, sandboxReceipt));

        return executeToolInvocation({
            app: host.app, options: host.options, toolRegistry: host.toolRegistry,
            toolExecutionCoordinator: host.toolExecutionCoordinator, fileAdapter: host.fileAdapter,
            memory: host.memory, approvalManager: host.toolApprovalManager,
            now: () => host.now(), signal: (id: string) => host.turnAbortScopes.signal(id), sandboxMode: (id: string) => effectiveSandboxMode(host.modes.sandboxMode(id), host.options),
            fail: (call: any, input: any, summary: any, receipt: any, error: any) => host.toolLifecycleController.failed(call, input, summary, receipt, error),
            recordLoop: (name: string, input: any, output: any) => loopDetector.record(name, input, output),
            trackPlan: (id: string, context: TurnExecutionContext, name: string, output: unknown) => host.trackPlanProgress(id, context, name, output),
            pushCompensation: (id: string, name: string, callId: string, capture: unknown) => host.pushToolCompensation(id, name, callId, capture),
            captureWriteHint: (id: string, context: TurnExecutionContext, call: any, def: any, snapshot: any) => host.verificationController.captureWriteHint(id, context, call, def, snapshot),
            pushFileSnapshot: (id: string, snapshot: any) => host.snapshots.pushFile(id, snapshot),
            trackEditedFile: (context: TurnExecutionContext, call: any, def: any, snapshot: any) => host.verificationController.trackEditedFile(context, call, def, snapshot)
        }, sessionId, toolCall, loopDetector, executionMode, toolCallInput, inputSummary, definition, sandboxReceipt, turnContext);
    }
}
