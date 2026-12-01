import { createRunContext } from '@tsdi/core';
import { defaultAgentOptions } from '../options';
import { computeTurnFalsifyRate } from '../harness/turn-metrics';
import { ContentAddressedSnapshotStore } from '../harness/ContentAddressedSnapshotStore';
import type { AgentMessage, AgentMessagePart } from './AgentMessage';
import type { TurnExecutionContext } from './TurnExecutionContext';
import { TurnHandler } from './TurnHandler';
import { TurnObservabilityController } from './TurnObservabilityController';
import { TurnResponseController } from './TurnResponseController';
import { TurnModelController } from './TurnModelController';
import { ToolInvocationController } from './ToolInvocationController';
import { TurnLifecycleController } from './TurnLifecycleController';
import { TurnHistoryController } from './TurnHistoryController';
import { SessionModeController } from './SessionModeController';
import { SessionGoalController } from './SessionGoalController';
import { WorkspaceRootController } from './WorkspaceRootController';
import { TurnCompensationController } from './TurnCompensationController';
import { DelegationSessionController } from './DelegationSessionController';
import { TurnLoopController } from './TurnLoopController';
import { PolicyResolutionController } from './PolicyResolutionController';
import { HookController } from './HookController';
import { SessionSnapshotController } from './SessionSnapshotController';
import { MemoryRetrievalController } from './MemoryRetrievalController';
import { TokenUsageController } from './TokenUsageController';
import { VerificationController } from './VerificationController';
import { TurnAssistantController } from './TurnAssistantController';
import { TurnRecoveryController } from './TurnRecoveryController';
import { ToolInvocationLifecycle } from './ToolInvocationLifecycle';
import { TurnTerminationController } from './TurnTerminationController';
import { TurnRequestController } from './TurnRequestController';
import { SessionPostTurnController } from './SessionPostTurnController';
import { TurnToolBatchController } from './TurnToolBatchController';

/**
 * Lazy wiring for the runtime's collaborating controllers.
 *
 * Kept out of `DefaultAgentRuntime` so that file stays focused on the public
 * runtime surface and turn entry points instead of composition details.
 */
export class RuntimeControllerRegistry {
    private turnObservability?: TurnObservabilityController;
    private turnResponseController?: TurnResponseController;
    private turnModelController?: TurnModelController;
    private toolInvocationController?: ToolInvocationController;
    private turnLifecycleController?: TurnLifecycleController;
    private turnHistoryController?: TurnHistoryController;
    private sessionModeController?: SessionModeController;
    private goalController?: SessionGoalController;
    private workspaceRootController?: WorkspaceRootController;
    private compensationController?: TurnCompensationController;
    private delegationSessionController?: DelegationSessionController;
    private turnLoopController?: TurnLoopController;
    private policyResolution?: PolicyResolutionController;
    private hooksController?: HookController;
    private sessionSnapshots?: SessionSnapshotController;
    private contentSnapshotStore?: ContentAddressedSnapshotStore;
    private memoryRetrieval?: MemoryRetrievalController;
    private tokenUsage?: TokenUsageController;
    private verification?: VerificationController;
    private turnAssistant?: TurnAssistantController;
    private turnRecovery?: TurnRecoveryController;
    private toolLifecycle?: ToolInvocationLifecycle;
    private turnTerminationController?: TurnTerminationController;
    private turnRequestController?: TurnRequestController;
    private postTurnController?: SessionPostTurnController;
    private turnToolBatch?: TurnToolBatchController;

    constructor(private readonly runtime: any) { }

    get observability(): TurnObservabilityController {
        const rt = this.runtime;
        return this.turnObservability ??= new TurnObservabilityController({
            app: rt.app, uuid: rt.uuid, telemetry: rt.telemetry,
            turnDiagnosticsStore: rt.turnDiagnosticsStore, compactionHistoryStore: rt.compactionHistoryStore
        });
    }

    get turnResponse(): TurnResponseController {
        const rt = this.runtime;
        return this.turnResponseController ??= new TurnResponseController({
            sessions: rt.sessions,
            createMessage: (role: AgentMessage['role'], content: string, name?: string, toolCallId?: string, metadata?: Record<string, any>) => rt.createMessage(role, content, name, toolCallId, metadata),
            assistant: this.assistant,
            executeTools: (id: string, calls: any, detector: any, tools: any, context: TurnExecutionContext) => rt.executeTools(id, calls, detector, tools, context),
            capturePromptCacheDiagnostics: (context: TurnExecutionContext, response: any) => rt.capturePromptCacheDiagnostics(context, response),
            captureAssistantDiagnostics: (id: string, messageId: string, message: AgentMessage, context: TurnExecutionContext) => rt.captureAssistantDiagnostics(id, messageId, message, context),
            buildPlanContinuation: (id: string, context: TurnExecutionContext) => rt.buildPlanContinuation(id, context)
        });
    }

    get turnModel(): TurnModelController {
        const rt = this.runtime;
        return this.turnModelController ??= new TurnModelController({
            source: rt,
            app: rt.app,
            sessions: rt.sessions,
            turnLoop: this.turnLoop,
            turnRequest: this.turnRequest,
            turnTermination: this.turnTermination,
            assistant: this.assistant,
            hooks: this.hooks,
            tokenUsageController: this.tokenUsageController,
            observability: this.observability,
            provider: () => rt.options.model?.provider,
            completeModelRequest: (request: any) => rt.completeModelRequest(request),
            collectStreamingResponse: (id: string, request: any) => rt.collectStreamingResponse(id, request),
            capturePromptCacheDiagnostics: (context: TurnExecutionContext, response: any) => rt.capturePromptCacheDiagnostics(context, response),
            captureAssistantDiagnostics: (id: string, messageId: string, message: AgentMessage, context: TurnExecutionContext) => rt.captureAssistantDiagnostics(id, messageId, message, context)
        });
    }

    get toolInvocation(): ToolInvocationController {
        const rt = this.runtime;
        return this.toolInvocationController ??= new ToolInvocationController({
            source: rt,
            options: rt.options,
            toolRegistry: rt.toolRegistry,
            app: rt.app,
            toolApprovalManager: rt.toolApprovalManager,
            toolExecutionCoordinator: rt.toolExecutionCoordinator,
            fileAdapter: rt.fileAdapter,
            memory: rt.memory,
            uuid: rt.uuid,
            workspaceTrust: rt.workspaceTrust,
            turnAbortScopes: rt.turnAbortScopes,
            toolLifecycleController: this.toolLifecycleController,
            verificationController: this.verificationController,
            snapshots: this.snapshots,
            modes: this.modes,
            hooks: this.hooks,
            resolveDelegationMode: (id: string, context?: TurnExecutionContext) => rt.resolveDelegationMode(id, context),
            checkArchetypeToolGate: (id: string, definition: any, input: Record<string, any>) => rt.checkArchetypeToolGate(id, definition, input),
            throwIfTurnCancelled: (id: string) => rt.throwIfTurnCancelled(id),
            now: () => rt.now(),
            trackPlanProgress: (id: string, context: TurnExecutionContext, name: string, output: unknown) => rt.trackPlanProgress(id, context, name, output),
            pushToolCompensation: (id: string, name: string, callId: string, capture: unknown) => rt.pushToolCompensation(id, name, callId, capture)
        });
    }

    get turnLifecycle(): TurnLifecycleController {
        const rt = this.runtime;
        return this.turnLifecycleController ??= new TurnLifecycleController({
            runtime: rt,
            app: rt.app,
            telemetry: rt.telemetry,
            warming: rt.warming,
            turnAbortScopes: rt.turnAbortScopes,
            options: rt.options,
            uuid: rt.uuid,
            sessions: rt.sessions,
            hooks: this.hooks,
            postTurn: this.postTurn,
            observability: this.observability,
            contextManager: rt.contextManager,
            pendingGitStepSnapshots: rt.pendingGitStepSnapshots,
            reviewGates: rt.reviewGates,
            acquireSessionTurnLock: (id: string) => rt.acquireSessionTurnLock(id),
            ensureSessionWorkspace: (id: string) => rt.ensureSessionWorkspace(id),
            waitForPendingArchetypeSwitch: (id: string) => rt.waitForPendingArchetypeSwitch(id),
            createMessage: (role: AgentMessage['role'], content: string, name?: string, toolCallId?: string, metadata?: Record<string, any>, parts?: AgentMessagePart[]) => rt.createMessage(role, content, name, toolCallId, metadata, parts),
            recordSessionTurnCheckpoint: (id: string, prompt: string) => rt.recordSessionTurnCheckpoint(id, prompt),
            ensureSessionTitle: (id: string) => rt.ensureSessionTitle(id),
            resolveSessionWorkspace: (id: string) => rt.resolveSessionWorkspace(id),
            createTurnDiagnostics: () => rt.createTurnDiagnostics(),
            createTurnRecovery: () => rt.createTurnRecovery(),
            beginGitStepSnapshot: (id: string, value?: string) => rt.beginGitStepSnapshot(id, value),
            bindGitStepSnapshot: (id: string, messageId: string, value?: string) => rt.bindGitStepSnapshot(id, messageId, value),
            completeTurn: (id: string, query: string, messageId: string, context: TurnExecutionContext) => rt.completeTurn(id, query, messageId, context),
            completeStreamingTurn: (id: string, query: string, messageId: string, context: TurnExecutionContext) => rt.completeStreamingTurn(id, query, messageId, context),
            evaluateSessionGoal: (id: string, text: string) => rt.evaluateSessionGoal(id, text),
            refreshSessionSummary: (id: string) => rt.refreshSessionSummary(id),
            rollbackTurnCompensations: (id: string, reason: 'cancelled' | 'error') => rt.rollbackTurnCompensations(id, reason),
            getTurnHandler: () => typeof rt.app?.get === 'function' ? rt.app.get(TurnHandler, null) : null,
            createRunContext: (injector: any) => createRunContext(injector ?? rt.app),
            processTurn: (value: any) => rt.processTurn(value)
        });
    }

    get turnHistory(): TurnHistoryController {
        const rt = this.runtime;
        return this.turnHistoryController ??= new TurnHistoryController(rt.turnHistoryStore, {
            sessions: rt.sessions, checkpoints: rt.sessionTurnCheckpoints, fileSnapshots: rt.fileSnapshotStore,
            undoFile: (id: string) => rt.undoFileChange(id), redoFile: (id: string) => rt.redoFileChange(id)
        });
    }

    get modes(): SessionModeController {
        const rt = this.runtime;
        return this.sessionModeController ??= new SessionModeController({
            options: rt.options,
            sessions: rt.sessions,
            messages: (id: string) => rt.getMessages(id),
            createMessage: (role: AgentMessage['role'], content: string) => rt.createMessage(role, content),
            resolveDefaultArchetype: () => this.policy.resolveDefaultArchetype()
        });
    }

    get goals(): SessionGoalController {
        return this.goalController ??= new SessionGoalController({ goalStore: this.runtime.goalStore });
    }

    get workspaceRoot(): WorkspaceRootController {
        const rt = this.runtime;
        return this.workspaceRootController ??= new WorkspaceRootController({
            options: rt.options,
            appArgs: rt.appArgs as { cwd?: string } | undefined,
            fileAdapter: rt.fileAdapter,
            sessions: rt.sessions
        });
    }

    get compensations(): TurnCompensationController {
        const rt = this.runtime;
        return this.compensationController ??= new TurnCompensationController({
            toolRegistry: rt.toolRegistry,
            memory: rt.memory,
            publish: (event: any) => rt.app.publishEvent(event),
            source: rt
        });
    }

    get delegation(): DelegationSessionController {
        const rt = this.runtime;
        return this.delegationSessionController ??= new DelegationSessionController({
            sessions: rt.sessions,
            delegationGraph: rt.delegationGraph,
            isTurnActive: (id: string) => rt.turnAbortScopes.isActive(id),
            cancelApprovals: (id: string) => rt.toolApprovalManager?.cancelBySession(id),
            cancelTurn: (id: string) => rt.turnAbortScopes.cancel(id),
            rollback: async (id: string, reason: string) => { await rt.rollbackTurnCompensations(id, reason); }
        });
    }

    get turnLoop(): TurnLoopController {
        const rt = this.runtime;
        return this.turnLoopController ??= new TurnLoopController({
            maxRounds: rt.options.maxToolRounds ?? defaultAgentOptions.maxToolRounds!,
            maxLoopRecoveries: rt.options.maxLoopRecoveries ?? defaultAgentOptions.maxLoopRecoveries!,
            throwIfTurnCancelled: (id: string) => rt.throwIfTurnCancelled(id),
            sleep: (ms: number) => rt.sleep(ms),
            enforceBudget: (id: string) => this.tokenUsageController.enforceBudget(id),
            resolveTermination: (context: TurnExecutionContext, max: number) => this.recoveryController.resolveTermination(context, max),
            promoteSteer: (id: string) => rt.promoteSteer(id),
            buildRequest: (id: string, query: string, userMessageId: string, context: TurnExecutionContext) => rt.buildModelRequest(id, query, userMessageId, context),
            maybeInjectPrompt: (request: any, context: TurnExecutionContext) => this.recoveryController.maybeInjectPrompt(request, context),
            prepareRequest: (id: string, request: any, context: TurnExecutionContext) => rt.prepareModelRequest(
                id, request, context.profile, computeTurnFalsifyRate(context.evidenceLedger), context.agent?.reasoning
            ),
            respond: (id: string, request: any) => rt.respondNonStreaming(id, request),
            respondStreaming: (id: string, request: any) => rt.respondStreaming(id, request),
            beginLiveTools: (id: string, context: TurnExecutionContext, detector: any, tools: any) => rt.liveToolScheduler!.begin(id, context, detector, tools, rt.options.tools?.parallelSafeTools ?? []),
            createMessage: (role: AgentMessage['role'], content: string) => rt.createMessage(role, content),
            shouldRetryEmptyResponse: (response: any) => this.assistant.shouldRetryEmptyResponse(response),
            shouldRecoverEmptyFollowUp: (request: any, response: any) => this.assistant.shouldRecoverEmptyFollowUp(request, response),
            findRecentToolError: (id: string) => this.assistant.findRecentToolError(id),
            handleResponse: (id: string, response: any, messageId: string, detector: any, tools: any, context: TurnExecutionContext) => rt.handleModelResponse(id, response, messageId, detector, tools!, context),
            runGate: (id: string, context: TurnExecutionContext, roundStartEvidence: number) => this.verificationController.runGate(
                id, context, roundStartEvidence, rt.options.maxRepairRounds ?? defaultAgentOptions.maxRepairRounds!
            ),
            warnNearToolRoundLimit: (id: string, round: number, maxRounds: number) => rt.warnNearToolRoundLimit(id, round, maxRounds),
            runRetry: (id: string, retry: Record<string, any>) => this.hooks.runRetry(id, retry),
            buildPlanContinuation: (id: string, context: TurnExecutionContext) => rt.buildPlanContinuation(id, context),
            append: async (id: string, message: AgentMessage) => { await rt.sessions.append(id, message); },
            finalizeResponse: (id: string, messageId: string, response: any, context: TurnExecutionContext) => rt.finalizeTurnResponse(id, messageId, response, context),
            completeTermination: (id: string, query: string, messageId: string, context: TurnExecutionContext, termination: string) => rt.completeTerminationMessage(id, query, messageId, context, termination),
            completeStreamingTermination: (id: string, query: string, messageId: string, context: TurnExecutionContext, termination: string) => rt.completeStreamingTerminationMessage(id, query, messageId, context, termination)
        });
    }

    get policy(): PolicyResolutionController {
        const rt = this.runtime;
        return this.policyResolution ??= new PolicyResolutionController({
            options: rt.options, approvalManager: () => rt.toolApprovalManager,
            sessionArchetype: (id: string) => this.modes.archetypes.get(id)
        });
    }

    get hooks(): HookController {
        const rt = this.runtime;
        return this.hooksController ??= new HookController({
            hookManager: rt.hookManager, sessions: rt.sessions,
            signal: (id: string) => rt.turnAbortScopes.signal(id),
            workspace: (id: string) => rt.resolveSessionWorkspace(id),
            createMessage: (role: AgentMessage['role'], content: string, metadata?: Record<string, any>) => rt.createMessage(role, content, undefined, undefined, metadata)
        });
    }

    get snapshots(): SessionSnapshotController {
        const rt = this.runtime;
        const contentSnapshots = this.contentSnapshotStore ??= rt.fileAdapter ? new ContentAddressedSnapshotStore(rt.fileAdapter) : undefined;
        return this.sessionSnapshots ??= new SessionSnapshotController({
            fileAdapter: rt.fileAdapter, fileSnapshots: rt.fileSnapshotStore, gitSnapshots: rt.gitStepSnapshotStore,
            contentSnapshots, workspace: (id: string) => rt.resolveSessionWorkspace(id), afterFileChange: (id: string) => this.turnHistory.afterFileChange(id)
        });
    }

    get memoryRetrievalController(): MemoryRetrievalController {
        const rt = this.runtime;
        return this.memoryRetrieval ??= new MemoryRetrievalController({
            sessions: rt.sessions, memory: rt.memory, memoryRetriever: rt.memoryRetriever,
            app: rt.app, source: rt
        });
    }

    get tokenUsageController(): TokenUsageController {
        const rt = this.runtime;
        return this.tokenUsage ??= new TokenUsageController({
            sessions: rt.sessions, options: rt.options, app: rt.app, source: rt,
            tokenBudgetTracker: rt.tokenBudgetTracker, totals: rt.sessionUsageTotals
        });
    }

    get verificationController(): VerificationController {
        const rt = this.runtime;
        return this.verification ??= new VerificationController({
            options: rt.options, turnDiagnosticsStore: rt.turnDiagnosticsStore,
            signal: (id: string) => rt.turnAbortScopes.signal(id),
            readFileText: (path: string) => this.snapshots.readText(path),
            resolveWriteTools: () => rt.resolveVerificationWriteTools().value,
            hasUnfinishedPlan: (id: string, context: TurnExecutionContext) => rt.hasUnfinishedPlan(id, context),
            falsificationSummary: (recovery: any) => this.recoveryController.buildFalsificationSummaryMessage(recovery)
        });
    }

    get assistant(): TurnAssistantController {
        const rt = this.runtime;
        return this.turnAssistant ??= new TurnAssistantController({
            sessions: rt.sessions,
            createMessage: (role: AgentMessage['role'], content: string, metadata?: Record<string, any>) => rt.createMessage(role, content, undefined, undefined, metadata)
        });
    }

    get recoveryController(): TurnRecoveryController {
        const rt = this.runtime;
        return this.turnRecovery ??= new TurnRecoveryController({
            createMessage: (role: AgentMessage['role'], content: string) => rt.createMessage(role, content)
        });
    }

    get toolLifecycleController(): ToolInvocationLifecycle {
        const rt = this.runtime;
        return this.toolLifecycle ??= new ToolInvocationLifecycle({
            app: rt.app, sessions: rt.sessions, toolRegistry: rt.toolRegistry as any,
            createMessage: (role: AgentMessage['role'], content: string, name?: string, toolCallId?: string, metadata?: Record<string, any>) => rt.createMessage(role, content, name, toolCallId, metadata),
            runAfterToolHooks: async (sessionId: string, result: any, workspace: string) => {
                await this.hooks.run('afterTool', sessionId, {
                    sessionId, workspace, stage: 'afterTool',
                    toolCall: { id: result.toolCall.id, name: result.toolCall.name, input: result.metadata?.toolCallInput },
                    executionMode: result.receipt.executionMode,
                    metadata: { receipt: result.receipt, error: result.error?.message, output: result.content }
                });
            }
        });
    }

    get turnTermination(): TurnTerminationController {
        const rt = this.runtime;
        return this.turnTerminationController ??= new TurnTerminationController({
            sessions: rt.sessions,
            buildWrapUp: (termination: string) => this.recoveryController.buildTerminationWrapUpMessage(termination),
            buildModelRequest: (sessionId: string, query: string, currentId: string, context: TurnExecutionContext) => rt.buildModelRequest(sessionId, query, currentId, context),
            prepareRequest: (sessionId: string, request: any, context: TurnExecutionContext) => rt.prepareModelRequest(sessionId, request, context.profile, computeTurnFalsifyRate(context.evidenceLedger), context.agent?.reasoning),
            completeModel: (request: any) => rt.completeModelRequest(request),
            collectStreaming: (sessionId: string, request: any) => rt.collectStreamingResponse(sessionId, request),
            recordUsage: (sessionId: string, response: any) => this.tokenUsageController.recordUsage(sessionId, response),
            publishCompleted: async (sessionId: string, response: any) => { await rt.app.publishEvent(this.tokenUsageController.buildCompletedEvent(sessionId, response)); },
            createMessage: (role: AgentMessage['role'], content: string, metadata?: Record<string, any>) => rt.createMessage(role, content, undefined, undefined, metadata)
        });
    }

    get turnRequest(): TurnRequestController {
        const rt = this.runtime;
        return this.turnRequestController ??= new TurnRequestController({
            sessions: rt.sessions, goalStore: rt.goalStore, contextManager: rt.contextManager,
            memory: rt.memory, promptBuilder: rt.promptBuilder, modelAdapter: rt.modelAdapter as any,
            options: rt.options,
            getRecentMessages: (messages: AgentMessage[], currentId: string) => rt.getRecentMessages(messages, currentId),
            getRelevantMemory: (query: string, sessionId: string) => this.memoryRetrievalController.getRelevantMemory(query, sessionId),
            publishContextPrepared: (sessionId: string, report: any) => rt.publishContextPreparedEvent(sessionId, report),
            getToolDefinitions: (sessionId: string) => rt.getToolDefinitions(sessionId),
            resolveArchetypeConfig: (sessionId: string) => rt.resolveArchetypeConfig(sessionId),
            resolveDelegationMode: (sessionId: string, context?: TurnExecutionContext) => rt.resolveDelegationMode(sessionId, context),
            createMessage: (role: AgentMessage['role'], content: string) => rt.createMessage(role, content)
        });
    }

    get postTurn(): SessionPostTurnController {
        const rt = this.runtime;
        return this.postTurnController ??= new SessionPostTurnController({
            sessions: rt.sessions, memory: rt.memory, summarizer: rt.summarizer,
            summaryAgent: rt.summaryAgent, experienceDistiller: rt.experienceDistiller,
            options: rt.options, app: rt.app, uuid: rt.uuid,
            signal: (sessionId: string) => rt.turnAbortScopes.signal(sessionId)
        });
    }

    get toolBatch(): TurnToolBatchController {
        const rt = this.runtime;
        return this.turnToolBatch ??= new TurnToolBatchController({
            options: rt.options,
            requiresApproval: rt.toolApprovalManager
                ? (name: string, input: any) => rt.toolApprovalManager!.requiresApproval(name, input)
                : undefined,
            getToolDefinition: (name: string) => rt.toolRegistry.getToolDefinition(name),
            runSequential: async (sessionId: string, call: any, detector: any, tools: any, context: TurnExecutionContext) => { await rt.invokeSingleTool(sessionId, call, detector, 'sequential', tools, context); },
            runParallel: (sessionId: string, call: any, detector: any, tools: any, context: TurnExecutionContext) => rt.performToolInvocation(sessionId, call, detector, 'parallel', tools, context),
            settle: async (sessionId: string, result: any, context: TurnExecutionContext) => {
                this.toolInvocation.recordToolEvidence(context, result.receipt, result.error);
                this.toolInvocation.maybeApplyDelegationQualityGate(sessionId, result, context);
                await this.toolLifecycleController.finalize(sessionId, result);
            },
            settleError: async (sessionId: string, error: any, context: TurnExecutionContext) => {
                this.toolInvocation.recordToolEvidence(context, {
                    receiptId: rt.uuid.generate(), toolCallId: 'unknown', toolName: 'unknown',
                    executionMode: 'parallel', status: 'error', error: error.message
                }, error);
                await rt.sessions.append(sessionId, rt.createMessage('tool', JSON.stringify({ error: error.message }), 'unknown', undefined, { error: error.message }));
            }
        });
    }
}
