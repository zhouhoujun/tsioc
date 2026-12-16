import { FileAdapter } from '@tsdi/common';
import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { ApplicationArguments, ApplicationContext, RunContext, Runner, UuidGenerator } from '@tsdi/core';
import { AgentRuntime, AgentTurnUndoResult, CancelTurnResult, CompactNowResult, FileUndoRedoResult } from './AgentRuntime';
import { SessionTurnCheckpoints } from './SessionTurnCheckpoints';
import { SessionExecutionCoordinator } from './SessionExecutionCoordinator';
import { promoteInboxSteers } from './SessionInboxPromotion';
import { TurnHistoryStore } from './TurnHistoryStore';
import { TurnHistoryController } from './TurnHistoryController';
import { TurnObservabilityController } from './TurnObservabilityController';
import { collectStreamingResponse as collectStreamingResponseView } from './TurnStreamCollector';
import { TurnToolBatchController } from './TurnToolBatchController';
import { SessionPostTurnController } from './SessionPostTurnController';
import { TurnRequestController } from './TurnRequestController';
import { TurnTerminationController } from './TurnTerminationController';
import { TurnRecoveryController } from './TurnRecoveryController';
import type { TurnRecoveryState, TurnRepairRecipe } from './TurnRecoveryState';
import { ToolInvocationLifecycle } from './ToolInvocationLifecycle';
import { TurnAssistantController } from './TurnAssistantController';
import { VerificationController } from './VerificationController';
import { TokenUsageController } from './TokenUsageController';
import { MemoryRetrievalController } from './MemoryRetrievalController';
import { SessionSnapshotController } from './SessionSnapshotController';
import { ContentAddressedSnapshotStore } from '../harness/ContentAddressedSnapshotStore';
import { ArtifactManifest, ArtifactStore } from '../artifacts/ArtifactStore';
import { compileArchetypePermissionRules } from '../permissions/archetype-rules';
import { PluginController, createRuntimePluginController } from '../plugins/PluginController';
import { LiveToolScheduler } from './LiveToolScheduler';
import { LocalEnvironment } from '../environment/AgentEnvironment';
import { HookController, applyRuntimeHooksTrust, readRuntimeHooksTrust, reloadRuntimeHooks } from './HookController';
import { PolicyResolutionController } from './PolicyResolutionController';
import { TurnLoopController } from './TurnLoopController';
import { TurnLifecycleController } from './TurnLifecycleController';
import { ToolInvocationController, type ToolInvocationResult } from './ToolInvocationController';
import { TurnResponseController } from './TurnResponseController';
import { toCompactNowResult } from './SessionCompactionResult';
import { describeSessionExecutionState } from './SessionExecutionState';
import { TurnModelController } from './TurnModelController';
import { RuntimeControllerRegistry } from './RuntimeControllerRegistry';
import { installRuntimeLocations } from './RuntimeLocations'; import type { LocationServiceMap } from '../location/LocationServiceMap';
import { alignSliceStartToToolRound as alignSliceStart, getRecentMessages as getRecentMessagesFromWindow } from './RecentMessageWindow';
import { captureAssistantDiagnostics as captureAssistant, capturePromptCacheDiagnostics as capturePromptCache, createTurnDiagnostics as createDiagnostics, createTurnRecovery as createRecovery } from './TurnDiagnosticsCapture';
import { SessionModeController } from './SessionModeController';
import { DelegationSessionController } from './DelegationSessionController';
import { SessionGoalController } from './SessionGoalController';
import { WorkspaceRootController } from './WorkspaceRootController';
import { TurnCompensationController } from './TurnCompensationController';
import { SessionTransientRequests } from './SessionTransientRequests';
import { SessionWarmingController, normalizeWarmingOptions } from './SessionWarmingController';
import type { TurnExecutionContext } from './TurnExecutionContext';
import { SCHEDULER_DEFAULT_SHUTDOWN_TIMEOUT_MS } from '../AgentLimits';
import { AgentTurnInput, AgentTurnAgentConfig } from './AgentTurnInput';
import { AgentTurnResult } from './AgentTurnResult';
import { AgentMessage, AgentMessagePart, AgentTurnMessageInput, normalizeAgentMessageParts } from './AgentMessage';
import { AgentErrorEvent, AgentMemoryUpdatedEvent, AgentTurnDiagnostics } from './AgentEvents';
import { TurnAbortScopes } from './TurnAbortScopes';
import { PlanContinuationTracker } from './PlanContinuation';
import { ModelAdapter } from '../model/ModelAdapter';
import { ModelRequest } from '../model/ModelRequest';
import { AgentToolCall, ModelResponse } from '../model/ModelResponse';
import { StreamChunk } from '../model/StreamChunk';
import { ToolRegistry } from '../tools/ToolRegistry';
import { ToolLoopDetector } from '../tools/ToolLoopDetector';
import { ApprovalManager, ApprovalRule } from '../tools/ToolApprovalManager';
import { SessionSearchMatch, SessionSearchOptions, SessionStore } from '../memory/SessionStore';
import { MemoryStore, AgentMemoryRecord } from '../memory/MemoryStore';
import { SessionSummarizer } from '../memory/SessionSummarizer';
import { AgentSummaryAgent } from '../memory/AgentSummaryAgent';
import { AGENT_ENVIRONMENT, AGENT_NATIVE_COMPACTION, AGENT_OPTIONS, AGENT_TELEMETRY, AGENT_WORKSPACE_TRUST, AgentWorkspaceTrustResolver } from '../tokens';
import { applyRuntimeMcpServers, reconnectRuntimeMcpServer } from './McpRuntimeControl';
import { AgentOptions, AgentPolicyResolution, defaultAgentOptions } from '../options';
import { ExperienceDistiller } from '../memory/ExperienceDistiller';
import { SystemPromptBuilder } from '../prompt/SystemPromptBuilder';
import { AgentClock, AGENT_CLOCK } from './Clock';
import { AgentContextManager, ContextPreparationReport, SynthesisOptions, SynthesisReport } from '../context/AgentContextManager';
import { AgentMemoryRetriever } from '../memory/AgentMemoryRetriever';
import { AgentToolDefinition } from '../tools/AgentTool';
import { FileSnapshot, FileSnapshotStore } from '../harness/FileSnapshotStore';
import { GitRevertResult, GitStepDiff, GitStepSnapshot, GitStepSnapshotStore } from '../harness/GitStepSnapshotStore';
import { AgentScheduler } from '../scheduler/AgentScheduler';
import { ToolExecutionCoordinator } from '../harness/ToolExecutionCoordinator';
import { ToolSchemaValidator } from '../harness/ToolSchemaValidator';
import { RateLimitManager } from '../harness/RateLimitManager';
import { OutputGuard } from '../harness/OutputGuard';
import { resolveRuntimeApprovalManager } from './approval-resolution';
import { CompactionHistoryStore } from '../harness/CompactionHistoryStore';
import { TurnDiagnosticsStore } from '../harness/TurnDiagnosticsStore';
import { DelegationEdgeStatus, DelegationGraphStore } from '../harness/DelegationGraphStore';
import { TokenBudgetScopeState, TokenBudgetTracker } from '../harness/TokenBudgetTracker';
import { AgentDelegationMode } from './DelegationMode';
import { nearToolRoundLimitPrompt } from './tool-round-budget';
import { AgentFunctionHookDefinition, AgentHookCommandExecutor, AgentHookManager, AgentHooksOptions, AgentLifecycleHookStage } from '../hooks/AgentHooks';
import { CreateGoalInput, Goal, GoalStatus, GoalStore } from '../goal/GoalStore';
import {
    AgentArchetype,
    DEFAULT_ARCHETYPE,
    buildArchetypeModeHint,
    buildArchetypeSwitchMessage,
    listArchetypes,
    resolveArchetype
} from '../archetype/AgentArchetype';

@Injectable()
export class DefaultAgentRuntime extends AgentRuntime {
    protected contextManager: AgentContextManager;
    protected toolApprovalManager?: ApprovalManager;
    protected hookManager?: AgentHookManager;
    protected _stopped = false;
    private reviewGates = new Map<string, { active: boolean; taskId: string }>();
    protected sessionExecution?: SessionExecutionCoordinator;
    protected turnAbortScopes = new TurnAbortScopes();
    protected pendingGitStepSnapshots = new Map<string, string>();
    protected planContinuation = new PlanContinuationTracker();
    protected sessionUsageTotals = new Map<string, { promptTokens: number; completionTokens: number; totalTokens: number }>(); protected sessionTurnCheckpoints = new SessionTurnCheckpoints(); private turnObservability?: TurnObservabilityController; private turnToolBatch?: TurnToolBatchController; private postTurnController?: SessionPostTurnController; private turnRequestController?: TurnRequestController; private turnTerminationController?: TurnTerminationController; private toolLifecycle?: ToolInvocationLifecycle; private turnAssistant?: TurnAssistantController; private verification?: VerificationController; private tokenUsage?: TokenUsageController; private memoryRetrieval?: MemoryRetrievalController; private sessionSnapshots?: SessionSnapshotController; private contentSnapshotStore?: ContentAddressedSnapshotStore; private artifactProvider?: ArtifactStore; private pluginController?: PluginController; private liveToolScheduler?: LiveToolScheduler; private hooksController?: HookController; private policyResolution?: PolicyResolutionController; private turnRecovery?: TurnRecoveryController; private warming?: SessionWarmingController; private transientRequests = new SessionTransientRequests({ buildRequest: (id, query) => this.buildModelRequest(id, query, '', undefined), complete: request => this.completeModelRequest(request) });
    private controllers?: RuntimeControllerRegistry;

    private get registry(): RuntimeControllerRegistry {
        return this.controllers ??= new RuntimeControllerRegistry(this);
    }

    protected tokenBudgetTracker: TokenBudgetTracker; public readonly locations: LocationServiceMap; protected static readonly MAX_PENDING_SESSION_TURNS = 32;
    constructor(
        protected modelAdapter: ModelAdapter,
        protected toolRegistry: ToolRegistry,
        protected sessions: SessionStore,
        protected memory: MemoryStore,
        protected summarizer: SessionSummarizer,
        @Inject(AGENT_OPTIONS, { defaultValue: defaultAgentOptions }) protected options: AgentOptions,
        protected app: ApplicationContext,
        protected uuid: UuidGenerator,
        @Optional() @Inject(ExperienceDistiller) protected experienceDistiller?: ExperienceDistiller,
        @Optional() protected promptBuilder?: SystemPromptBuilder,
        @Optional() protected approvalManagerInput?: ApprovalManager,
        @Optional() protected injectedContextManager?: AgentContextManager,
        @Optional() @Inject(AgentMemoryRetriever) protected memoryRetriever?: AgentMemoryRetriever,
        @Optional() protected toolExecutionCoordinator?: ToolExecutionCoordinator,
        @Optional() protected compactionHistoryStore?: CompactionHistoryStore,
        @Optional() protected turnDiagnosticsStore?: TurnDiagnosticsStore,
        @Optional() protected delegationGraph?: DelegationGraphStore,
        @Optional() protected fileSnapshotStore?: FileSnapshotStore,
        @Optional() protected gitStepSnapshotStore?: GitStepSnapshotStore,
        @Optional() protected appArgs?: ApplicationArguments,
        @Optional() protected fileAdapter?: FileAdapter,
        @Optional() protected hookExecutor?: AgentHookCommandExecutor,
        @Optional() @Inject(AgentSummaryAgent) protected summaryAgent?: AgentSummaryAgent,
        @Optional() protected goalStore?: GoalStore,
        @Optional() @Inject(AGENT_CLOCK, { defaultValue: null }) protected clock?: AgentClock,
        @Optional() @Inject(AGENT_WORKSPACE_TRUST, { defaultValue: null }) protected workspaceTrust?: AgentWorkspaceTrustResolver | null,
        @Optional() @Inject(AGENT_TELEMETRY) protected telemetry?: import('../harness/AgentTelemetry').AgentTelemetry,
        @Optional() protected turnHistoryStore?: TurnHistoryStore,
        @Optional() @Inject(AGENT_ENVIRONMENT) protected injectedEnvironment?: import('../environment/AgentEnvironment').AgentEnvironment,
        @Optional() @Inject(AGENT_NATIVE_COMPACTION) protected nativeCompactionProvider?: import('../context/NativeCompactionProvider').AgentNativeCompactionProvider
    ) {
        super();
        this.tokenBudgetTracker = new TokenBudgetTracker(this.options.tokenBudget); this.locations = installRuntimeLocations(this);
        this.contextManager = (this.injectedContextManager ?? new AgentContextManager()).configure({
            maxHistoryTokens: this.options.context?.maxHistoryTokens,
            maxMemoryRecords: this.options.context?.maxMemoryRecords,
            maxToolResults: this.options.context?.maxToolResultChars,
            recentMessageWindow: this.options.context?.compactionRecentMessages,
            compactionMinTokens: this.options.context?.compactionMinTokens,
            experienceMemory: this.options.context?.experienceMemory,
        });
        if (this.summarizer && this.options.context?.compactionThreshold) {
            this.contextManager.setSummarizer(this.summarizer, this.options.context.compactionThreshold);
        }
        this.approvalManager = this.toolApprovalManager = this.resolveApprovalManager(this.approvalManagerInput);
        this.contextManager.nativeCompaction = this.nativeCompactionProvider;
        this.toolApprovalManager?.setPermissionRules?.(() => this.options.policy?.permissions);
        this.toolApprovalManager?.setPermissionLayer?.('agent', request => compileArchetypePermissionRules(this.modes.archetypeConfig(request.sessionId ?? ''))); this.toolApprovalManager?.setPermissionLayer?.('policy', () => this.options.policy?.policies);
        if (!this.toolExecutionCoordinator) {
            this.toolExecutionCoordinator = new ToolExecutionCoordinator(
                this.toolRegistry,
                new ToolSchemaValidator(),
                new RateLimitManager(this.clock),
                new OutputGuard(),
                this.app,
                this.uuid,
                undefined,
                undefined,
                undefined,
                this.telemetry
            );
        }
        this.hookManager = new AgentHookManager(this.options.hooks, this.hookExecutor);
        this.liveToolScheduler = new LiveToolScheduler();
        this.toolRegistry.useEnvironment?.(this.options.environment ?? this.injectedEnvironment ?? new LocalEnvironment(this.fileAdapter, this.resolveWorkspace()));
        this.pluginController = createRuntimePluginController(this);
        const warmingOptions = normalizeWarmingOptions(this.options.warming);
        this.warming = warmingOptions ? new SessionWarmingController({ warm: (id, prompt) => this.warmSession(id, prompt), isBusy: id => this.turnAbortScopes.isActive(id) }, warmingOptions) : undefined;
        this.contextManager.setCompactionHookRunner(async (stage, compaction) => {
            if (!compaction.sessionId || !this.hookManager?.hasHooks(stage)) {
                return;
            }
            await this.hooks.run(stage, compaction.sessionId, {
                sessionId: compaction.sessionId,
                workspace: await this.resolveSessionWorkspace(compaction.sessionId),
                stage,
                compaction
            });
        });
    }
    protected now(): number {
        return this.clock?.now() ?? Date.now();
    }
    protected async sleep(ms: number): Promise<void> {
        if (!Number.isFinite(ms) || ms <= 0) {
            return;
        }
        await new Promise<void>(resolve => setTimeout(resolve, ms));
    }
    updateModelOptions(model?: AgentOptions['model']): void { if (!model) return; if (this.options === defaultAgentOptions) { this.options = { ...defaultAgentOptions, model: { ...model } }; } else { this.options.model = model; } this.modelAdapter.updateOptions?.(model); void this.hooks.runConfig({ model }); }
    async runTurn(
        sessionId: string,
        input: string,
        principalId?: string,
        message?: AgentTurnMessageInput,
        profile?: string,
        agent?: AgentTurnAgentConfig, workspace?: string
    ): Promise<AgentTurnResult> {
        return this.turnLifecycle.runTurn(sessionId, input, principalId, message, profile, agent, workspace);
    }

    @Runner()
    async start(): Promise<void> {
        this._stopped = false;
        await this.executionCoordinator().recover().catch(() => []);
        await this.pluginController?.load();
        const bootstrapTurn = this.options.bootstrapTurn;
        if (!bootstrapTurn?.enabled || !bootstrapTurn.input?.trim()) {
            return;
        }
        const result = await this.runTurn(bootstrapTurn.sessionId || 'default', bootstrapTurn.input);
        bootstrapTurn.output = result.message.content;
    }
    async stop(): Promise<void> {
        if (this._stopped) {
            return;
        }
        this._stopped = true;
        this.warming?.dispose();
        const timeout = this.options.scheduler?.shutdownTimeoutMs ?? SCHEDULER_DEFAULT_SHUTDOWN_TIMEOUT_MS;
        const timer = setTimeout(() => {
            this.app.publishEvent(new AgentErrorEvent(this, 'system', new Error(`Forced shutdown after ${timeout}ms`)))
                .catch(() => {});
        }, timeout);
        try {
            const shutdownEvents = this.app.get(AgentScheduler, null);
            if (shutdownEvents && typeof (shutdownEvents as any).stop === 'function') {
                await (shutdownEvents as any).stop();
            }
        } catch {
            return;
        } finally {
            clearTimeout(timer);
        }
    }
    async executeTurn(input: AgentTurnInput, _context: RunContext): Promise<AgentTurnResult> {
        return this.processTurn(input);
    }
    async processTurn(input: AgentTurnInput): Promise<AgentTurnResult> {
        return this.turnLifecycle.run(input);
    }

    synthesizeExperiences(options?: SynthesisOptions): SynthesisReport {
        return this.contextManager.synthesizeExperiences(options);
    }
    override async createGoal(input: CreateGoalInput, sessionId?: string): Promise<Goal> { return this.goals.create(input, sessionId); }
    override async listGoals(status?: GoalStatus): Promise<Goal[]> { return this.goals.list(status); }
    override async getGoal(goalId: string): Promise<Goal | undefined> { return this.goals.get(goalId); }
    override async getSessionGoal(sessionId: string): Promise<Goal | undefined> { return this.goals.getSessionGoal(sessionId); }
    override async linkSessionGoal(sessionId: string, goalId?: string): Promise<void> { await this.goals.linkSession(sessionId, goalId); }
    override async updateGoal(goalId: string, patch: Partial<Pick<Goal, 'title' | 'objective' | 'successCriteria' | 'status'>>): Promise<Goal> {
        return this.goals.update(goalId, patch);
    }
    private async evaluateSessionGoal(sessionId: string, assistantText: string): Promise<void> { await this.goals.evaluateCompletion(sessionId, assistantText); }
    async *runStreamingTurn(
        sessionId: string,
        input: string,
        principalId?: string,
        message?: AgentTurnMessageInput,
        profile?: string,
        agent?: AgentTurnAgentConfig, workspace?: string
    ): AsyncGenerator<StreamChunk> {
        yield* this.turnLifecycle.stream({ sessionId, input, principalId, message, profile, agent, workspace }, workspace);
    }

    protected async ensureSessionWorkspace(sessionId: string): Promise<void> { await this.workspaceRoot.ensureSessionWorkspace(sessionId); }

    protected async resolveSessionWorkspace(sessionId: string): Promise<string | undefined> { return this.workspaceRoot.resolveSessionWorkspace(sessionId); }

    protected resolveWorkspace(): string | undefined { return this.workspaceRoot.resolveWorkspace(); }

    async putMemory(sessionId: string, key: string, value: string, scope: 'session' | 'global' = 'session'): Promise<AgentMemoryRecord> {
        const record: AgentMemoryRecord = {
            id: `${Date.now()}-${Math.random()}`,
            sessionId,
            key,
            value,
            scope,
            createdAt: Date.now()
        };
        await this.memory.put(record);
        await this.app.publishEvent(new AgentMemoryUpdatedEvent(this, sessionId, record));
        return record;
    }

    async searchMemory(sessionId: string, query: string): Promise<AgentMemoryRecord[]> {
        return this.memory.search(query, sessionId);
    }

    async getMessages(sessionId: string): Promise<AgentMessage[]> {
        return (await this.sessions.get(sessionId)).messages;
    }

    async markSessionAutomation(sessionId: string): Promise<void> {
        const state = await this.sessions.get(sessionId);
        await this.sessions.setProjectMetadata(sessionId, {
            projectId: state.projectId,
            primaryThreadId: state.primaryThreadId,
            originThreadId: state.originThreadId,
            sessionRole: 'automation',
            rootRequest: state.rootRequest,
            focusSummary: state.focusSummary,
            threadStatus: state.threadStatus
        });
    }

    async searchSessions(query: string, options?: SessionSearchOptions): Promise<SessionSearchMatch[]> {
        return this.sessions.search(query, options);
    }

    async cancelTurn(sessionId: string): Promise<CancelTurnResult> {
        if (!this.turnAbortScopes.isActive(sessionId)) {
            return { cancelled: false, compensated: 0, toolCallIds: [] };
        }
        // Drop any pending approval requests for the session so the UI never
        // keeps stale entries after the turn is cancelled.
        this.toolApprovalManager?.cancelBySession(sessionId);
        this.turnAbortScopes.cancel(sessionId);
        // Cascade cancellation to any running child (sub-agent) sessions so
        // spawned workers do not keep running after their parent is cancelled.
        await this.cancelChildTurns(sessionId);
        // Undo the side effects the turn already applied, newest first.
        const rollback = await this.rollbackTurnCompensations(sessionId, 'cancelled');
        return { cancelled: true, ...rollback };
    }

    override setReviewGate(sessionId: string, taskId: string): void { this.reviewGates.set(sessionId, { active: true, taskId }); }

    override clearReviewGate(sessionId: string): void { this.reviewGates.delete(sessionId); }

    override getReviewGateStatus(sessionId: string): { active: boolean; taskId?: string } {
        const gate = this.reviewGates.get(sessionId);
        return gate ? { active: gate.active, taskId: gate.taskId } : { active: false };
    }

    /**
     * Force a context compaction for the session right now (backing the manual
     * `/compact` command). Rejects when a turn is currently running, because a
     * mid-turn snapshot would race the in-flight turn's message mutations.
     * Reuses the exact same compaction pipeline + history recording + event
     * emission as the automatic overflow path.
     */
    async compactNow(sessionId: string, reason?: string): Promise<CompactNowResult> {
        if (this.executionCoordinator().isActive(sessionId)) {
            return { sessionId, compacted: false, reason, error: 'turn-in-progress' };
        }
        if (!await this.sessions.has(sessionId)) {
            return { sessionId, compacted: false, reason, error: 'session-not-found' };
        }
        const messages = (await this.sessions.get(sessionId)).messages;
        const prepared = await this.contextManager.compactNow(messages, sessionId);
        const report = prepared.report;
        // Same history record + context-prepared event as the overflow path.
        await this.publishContextPreparedEvent(sessionId, report);
        return toCompactNowResult(sessionId, reason, report, prepared.messages);
    }

    registerChildSession(parentSessionId: string, childSessionId: string, metadata?: Record<string, any>): void {
        this.delegation.register(parentSessionId, childSessionId, metadata);
    }

    unregisterChildSession(parentSessionId: string, childSessionId: string, status?: DelegationEdgeStatus): void {
        this.delegation.unregister(parentSessionId, childSessionId, status);
    }

    protected async cancelChildTurns(sessionId: string): Promise<void> {
        await this.delegation.cancelChildren(sessionId);
    }

    protected getCompensationStack(sessionId: string): ReturnType<TurnCompensationController['getStack']> {
        return this.compensations.getStack(sessionId);
    }

    protected pushToolCompensation(sessionId: string, toolName: string, toolCallId: string, captured: unknown): void {
        this.compensations.push(sessionId, toolName, toolCallId, captured);
    }

    protected async rollbackTurnCompensations(
        sessionId: string,
        reason: 'cancelled' | 'error'
    ): Promise<{ compensated: number; toolCallIds: string[] }> {
        return this.compensations.rollback(sessionId, reason);
    }
    private get observability(): TurnObservabilityController {
        return this.registry.observability;
    }

    private get turnResponse(): TurnResponseController {
        return this.registry.turnResponse;
    }

    private get turnModel(): TurnModelController {
        return this.registry.turnModel;
    }

    private get toolInvocation(): ToolInvocationController {
        return this.registry.toolInvocation;
    }

    private get turnLifecycle(): TurnLifecycleController {
        return this.registry.turnLifecycle;
    }

    private get turnHistory(): TurnHistoryController {
        return this.registry.turnHistory;
    }

    override async getSessionInbox(sessionId: string) { return this.sessions.listInbox(sessionId); }

    override async replaceSessionInbox(sessionId: string, items: import('../memory/SessionStore').AgentSessionInboxItem[]) { return this.sessions.replaceInbox(sessionId, items); }

    override async appendInboxItem(sessionId: string, item: import('../memory/SessionStore').AgentSessionInboxItem) { return this.sessions.appendInboxItem(sessionId, item); }

    override async undoTurn(sessionId: string): Promise<AgentTurnUndoResult> {
        if (this.executionCoordinator().isActive(sessionId)) { return { restored: false }; }
        return this.turnHistory.undo(sessionId);
    }

    override async redoTurn(sessionId: string): Promise<AgentTurnUndoResult> { if (this.executionCoordinator().isActive(sessionId)) { return { restored: false }; } return this.turnHistory.redo(sessionId); }

    private async promoteSteer(sessionId: string): Promise<void> {
        await promoteInboxSteers(this.sessions, sessionId, (role, content, metadata) => this.createMessage(role, content, undefined, undefined, metadata));
    }

    private async recordSessionTurnCheckpoint(sessionId: string, prompt: string): Promise<void> {
        try { await this.turnHistory.record(sessionId, prompt); } catch { /* Undo falls back to per-file snapshots. */ }
    }

    override async undoFileChange(sessionId: string): Promise<FileUndoRedoResult> { return this.snapshots.undoFile(sessionId); }

    override async redoFileChange(sessionId: string): Promise<FileUndoRedoResult> { return this.snapshots.redoFile(sessionId); }

    override listFileSnapshots(sessionId: string): FileSnapshot[] { return this.snapshots.listFiles(sessionId); }

    override async captureGitStepSnapshot(sessionId: string, workspace: string, messageId: string): Promise<GitStepSnapshot | null> { return this.snapshots.captureGit(sessionId, workspace, messageId); }

    override async revertGitStepSnapshot(sessionId: string, messageId: string): Promise<GitRevertResult> { return this.snapshots.revertGit(sessionId, messageId); }

    override async unrevertGitStepSnapshot(sessionId: string): Promise<GitRevertResult> { return this.snapshots.unrevertGit(sessionId); }

    override async listGitStepSnapshots(sessionId: string): Promise<GitStepSnapshot[]> { return this.snapshots.listGit(sessionId); }

    override async diffGitStepSnapshot(sessionId: string, ref: string): Promise<GitStepDiff | null> { return this.snapshots.diffGit(sessionId, ref); }
    stageSessionRevert(sessionId: string, messageId: string, paths?: string[]) { return this.snapshots.stageRevert(sessionId, messageId, paths); }
    clearStagedSessionRevert(sessionId: string): boolean { return this.snapshots.clearStagedRevert(sessionId); }
    commitStagedSessionRevert(sessionId: string): Promise<GitRevertResult> { return this.snapshots.commitStagedRevert(sessionId); }

    protected async beginGitStepSnapshot(sessionId: string, workspace?: string): Promise<void> { return this.snapshots.beginGit(sessionId, workspace); }

    protected async bindGitStepSnapshot(sessionId: string, messageId: string, workspace?: string): Promise<void> { await this.snapshots.bindGit(sessionId, messageId, workspace); }

    protected throwIfTurnCancelled(sessionId: string): void {
        this.turnAbortScopes.throwIfCancelled(sessionId);
    }
    /** Complete with a model span; streaming keeps its own chunk-level path. */
    protected completeModelRequest(request: ModelRequest): Promise<ModelResponse> {
        const span = this.telemetry?.startSpan('model.complete', { model: request.model });
        return this.modelAdapter.complete(request).then(
            response => { span?.end('ok'); return response; },
            error => { span?.end('error', { error: error instanceof Error ? error.message : String(error) }); throw error; }
        );
    }
    /** Stream with a model span that ends on completion or failure. */
    protected async *streamModelRequest(request: ModelRequest): AsyncGenerator<any, void, any> {
        const span = this.telemetry?.startSpan('model.stream', { model: request.model });
        try { yield* this.modelAdapter.stream(request); span?.end('ok'); }
        catch (error) { span?.end('error', { error: error instanceof Error ? error.message : String(error) }); throw error; }
    }
    protected prepareModelRequest(sessionId: string, request: ModelRequest, profile?: string, falsifyRate?: number, reasoning?: boolean): ModelRequest {
        this.throwIfTurnCancelled(sessionId);
        request.signal = this.turnAbortScopes.signal(sessionId);
        const resolvedProfile = profile || this.modes.modelProfile(sessionId);
        if (resolvedProfile) {
            request.profile = resolvedProfile;
        }
        if (falsifyRate != null) {
            request.falsifyRate = falsifyRate;
        }
        if (reasoning != null) {
            request.reasoning = reasoning;
        }
        return request;
    }

    private async completeTurn(sessionId: string, query: string, currentUserMessageId: string, turnContext: TurnExecutionContext): Promise<AgentTurnResult> {
        return this.turnModel.completeTurn(sessionId, query, currentUserMessageId, turnContext);
    }

    private async *respondNonStreaming(sessionId: string, request: ModelRequest): AsyncGenerator<StreamChunk, ModelResponse, void> {
        return yield* this.turnModel.respondNonStreaming(sessionId, request);
    }

    private async *respondStreaming(sessionId: string, request: ModelRequest): AsyncGenerator<StreamChunk, ModelResponse, void> {
        return yield* this.turnModel.respondStreaming(sessionId, request);
    }

    private async finalizeTurnResponse(sessionId: string, currentUserMessageId: string, response: ModelResponse, turnContext: TurnExecutionContext): Promise<AgentMessage> {
        return this.turnModel.finalizeTurnResponse(sessionId, currentUserMessageId, response, turnContext);
    }

    private async *completeStreamingTurn(sessionId: string, query: string, currentUserMessageId: string, turnContext: TurnExecutionContext): AsyncGenerator<StreamChunk, AgentTurnResult, void> {
        return yield* this.turnModel.completeStreamingTurn(sessionId, query, currentUserMessageId, turnContext);
    }

    override async askSideQuestion(sessionId: string, question: string): Promise<string> { return this.transientRequests.askSideQuestion(sessionId, question); }
    /** Send a transient keep-alive request; the response never enters history. */
    async warmSession(sessionId: string, prompt: string): Promise<void> { await this.transientRequests.warm(sessionId, prompt); }

    private async buildModelRequest(sessionId: string, query: string, currentUserMessageId: string, turnContext?: TurnExecutionContext): Promise<ModelRequest> {
        return this.turnModel.buildModelRequest(sessionId, query, currentUserMessageId, turnContext);
    }

    private async publishContextPreparedEvent(sessionId: string, report: ContextPreparationReport): Promise<void> {
        return this.turnModel.publishContextPreparedEvent(sessionId, report);
    }

    private createTurnDiagnostics(): AgentTurnDiagnostics { return createDiagnostics(); }

    private createTurnRecovery(): TurnRecoveryState { return createRecovery(); }

    private async completeTerminationMessage(sessionId: string, query: string, currentUserMessageId: string, turnContext: TurnExecutionContext, termination: string): Promise<AgentMessage> {
        return this.turnModel.completeTerminationMessage(sessionId, query, currentUserMessageId, turnContext, termination);
    }

    private async *completeStreamingTerminationMessage(sessionId: string, query: string, currentUserMessageId: string, turnContext: TurnExecutionContext, termination: string): AsyncGenerator<StreamChunk, AgentMessage, void> {
        return yield* this.turnModel.completeStreamingTerminationMessage(sessionId, query, currentUserMessageId, turnContext, termination);
    }

    private async recordCompactionHistory(sessionId: string, report: ContextPreparationReport): Promise<void> {
        return this.turnModel.recordCompactionHistory(sessionId, report);
    }

    private capturePromptCacheDiagnostics(turnContext: TurnExecutionContext, response: ModelResponse): void {
        capturePromptCache(turnContext.diagnostics, response);
    }

    private async captureAssistantDiagnostics(
        sessionId: string,
        currentUserMessageId: string,
        message: AgentMessage,
        turnContext: TurnExecutionContext
    ): Promise<void> {
        const messages = (await this.sessions.get(sessionId)).messages;
        captureAssistant(turnContext.diagnostics, message, messages, currentUserMessageId);
    }

    setSessionToolFilter(sessionId: string, toolsets: string[]): void { this.modes.setToolFilter(sessionId, toolsets); }
    clearSessionToolFilter(sessionId: string): void { this.modes.clearToolFilter(sessionId); }
    setSessionModelProfile(sessionId: string, profileName: string): void { this.modes.setModelProfile(sessionId, profileName); }
    clearSessionModelProfile(sessionId: string): void { this.modes.clearModelProfile(sessionId); }
    protected resolveDefaultArchetype(): AgentPolicyResolution<string> { return this.policy.resolveDefaultArchetype(); }

    resolveSessionArchetype(sessionId: string): AgentPolicyResolution<string> { return this.policy.resolveSessionArchetype(sessionId); }

    resolveVerificationWriteTools(): AgentPolicyResolution<string[]> { return this.policy.resolveVerificationWriteTools(); }

    resolveApprovalRequired(): AgentPolicyResolution<ApprovalRule[]> { return this.policy.resolveApprovalRequired(); }

    resolveApprovalAutoReview(): AgentPolicyResolution<boolean> { return this.policy.resolveApprovalAutoReview(); }

    setApprovalTimeout(timeoutMs: number): void { this.policy.setApprovalTimeout(timeoutMs); }

    setPlanMode(sessionId: string, enabled: boolean): void { this.modes.setPlanMode(sessionId, enabled); }

    isPlanMode(sessionId: string): boolean { return this.modes.isPlanMode(sessionId); }

    setSessionArchetype(sessionId: string, archetype: string | null | undefined): void { this.modes.setArchetype(sessionId, archetype); }

    protected async waitForPendingArchetypeSwitch(sessionId: string): Promise<void> { await this.modes.waitForPendingSwitch(sessionId); }

    getSessionArchetype(sessionId: string): string { return this.modes.getArchetype(sessionId); }

    listArchetypes(): string[] { return this.modes.listArchetypeNames(); }

    listAgentProfiles(): AgentArchetype[] { return this.modes.listAgentProfiles(); }

    protected resolveArchetypeConfig(sessionId: string): AgentArchetype | undefined { return this.modes.archetypeConfig(sessionId); }

    override async setSessionWorkspace(sessionId: string, workspace?: string): Promise<void> { await this.sessions.setWorkspace(sessionId, workspace); }

    setSessionSandboxMode(sessionId: string, mode?: import('../harness/sandbox-exec').SandboxMode | null): void { this.modes.setSandboxMode(sessionId, mode); }

    getSessionSandboxMode(sessionId: string): import('../harness/sandbox-exec').SandboxMode | undefined { return this.modes.sandboxMode(sessionId); }

    override setSessionDelegationMode(sessionId: string, mode?: AgentDelegationMode | null): void { this.modes.setDelegationMode(sessionId, mode); }

    protected resolveDefaultDelegationMode(): AgentPolicyResolution<AgentDelegationMode> { return this.modes.resolveDefaultDelegationMode(); }

    resolveSessionDelegationMode(sessionId: string): AgentPolicyResolution<AgentDelegationMode> { return this.modes.resolveSessionDelegationMode(sessionId); }

    override getSessionDelegationMode(sessionId: string): AgentDelegationMode { return this.modes.getDelegationMode(sessionId); }

    protected resolveDelegationMode(sessionId: string, turnContext?: TurnExecutionContext): AgentDelegationMode { return this.modes.resolveDelegationMode(sessionId, turnContext); }

    private getToolDefinitions(sessionId: string): AgentToolDefinition[] {
        return this.modes.applyToolFilter(sessionId, this.toolRegistry.getCallableToolDefinitions(sessionId));
    }

    protected checkArchetypeToolGate(
        sessionId: string,
        definition: AgentToolDefinition,
        input: Record<string, any>
    ): string | undefined {
        return this.modes.checkToolGate(sessionId, definition, input);
    }

    private async *collectStreamingResponse(sessionId: string, request: ModelRequest): AsyncGenerator<StreamChunk, ModelResponse, void> {
        return yield* collectStreamingResponseView({
            source: this,
            stream: req => this.streamModelRequest(req),
            publish: event => this.app.publishEvent(event),
            estimateTokens: text => this.contextManager.estimateTokens(text),
            buildCompletedEvent: (id, response) => this.tokenUsageController.buildCompletedEvent(id, response),
            onToolCalls: calls => this.liveToolScheduler!.start(calls, (id, call, detector, tools, context) => this.performToolInvocation(id, call, detector, 'parallel', tools, context))
        }, sessionId, request);
    }

    /** Tell the model how many tool rounds are left, once, before the cap hits. */
    private async warnNearToolRoundLimit(sessionId: string, round: number, maxRounds: number): Promise<void> {
        const prompt = nearToolRoundLimitPrompt(round, maxRounds);
        if (prompt) {
            await this.sessions.append(sessionId, this.createMessage('user', prompt));
        }
    }

    private async handleModelResponse(
        sessionId: string,
        response: ModelResponse,
        currentUserMessageId: string,
        loopDetector: ToolLoopDetector,
        callableTools: AgentToolDefinition[],
        turnContext: TurnExecutionContext
    ): Promise<{ message?: AgentMessage }> {
        return this.turnResponse.handleModelResponse(sessionId, response, currentUserMessageId, loopDetector, callableTools, turnContext);
    }

    private trackPlanProgress(sessionId: string, turnContext: TurnExecutionContext, toolName: string, output: unknown): void {
        this.planContinuation.track(sessionId, turnContext, toolName, output);
    }

    private hasUnfinishedPlan(sessionId: string, turnContext: TurnExecutionContext): boolean {
        return this.planContinuation.hasUnfinished(sessionId, turnContext);
    }

    private buildPlanContinuation(sessionId: string, turnContext: TurnExecutionContext): string | undefined {
        return this.planContinuation.build(sessionId, turnContext, this.options.maxPlanContinuations ?? defaultAgentOptions.maxPlanContinuations ?? 3);
    }

    private get modes(): SessionModeController {
        return this.registry.modes;
    }

    private get goals(): SessionGoalController {
        return this.registry.goals;
    }


    private get workspaceRoot(): WorkspaceRootController {
        return this.registry.workspaceRoot;
    }


    private get compensations(): TurnCompensationController {
        return this.registry.compensations;
    }


    private get delegation(): DelegationSessionController {
        return this.registry.delegation;
    }


    private get turnLoop(): TurnLoopController {
        return this.registry.turnLoop;
    }

    private get policy(): PolicyResolutionController {
        return this.registry.policy;
    }

    private get hooks(): HookController {
        return this.registry.hooks;
    }

    private get snapshots(): SessionSnapshotController {
        return this.registry.snapshots;
    }

    private get memoryRetrievalController(): MemoryRetrievalController {
        return this.registry.memoryRetrievalController;
    }

    private get tokenUsageController(): TokenUsageController {
        return this.registry.tokenUsageController;
    }

    private get verificationController(): VerificationController {
        return this.registry.verificationController;
    }

    private get assistant(): TurnAssistantController {
        return this.registry.assistant;
    }

    private get recoveryController(): TurnRecoveryController {
        return this.registry.recoveryController;
    }

    private get toolLifecycleController(): ToolInvocationLifecycle {
        return this.registry.toolLifecycleController;
    }

    private get turnTermination(): TurnTerminationController {
        return this.registry.turnTermination;
    }

    private get turnRequest(): TurnRequestController {
        return this.registry.turnRequest;
    }

    private get postTurn(): SessionPostTurnController {
        return this.registry.postTurn;
    }

    private get toolBatch(): TurnToolBatchController {
        return this.registry.toolBatch;
    }

    private async executeTools(sessionId: string, toolCalls: AgentToolCall[], loopDetector: ToolLoopDetector, callableTools: AgentToolDefinition[], turnContext: TurnExecutionContext): Promise<void> {
        return this.toolBatch.execute(sessionId, toolCalls, loopDetector, callableTools, turnContext);
    }

    private async invokeSingleTool(
        sessionId: string,
        toolCall: { id: string; name: string; input?: any },
        loopDetector: ToolLoopDetector,
        executionMode: 'sequential' | 'parallel',
        callableTools: AgentToolDefinition[],
        turnContext: TurnExecutionContext,
        persistMessage = true
    ): Promise<Error | undefined> {
        return this.toolInvocation.invokeSingleTool(sessionId, toolCall, loopDetector, executionMode, callableTools, turnContext, persistMessage);
    }

    private async performToolInvocation(
        sessionId: string,
        toolCall: { id: string; name: string; input?: any },
        loopDetector: ToolLoopDetector,
        executionMode: 'sequential' | 'parallel',
        callableTools: AgentToolDefinition[],
        turnContext: TurnExecutionContext
    ): Promise<ToolInvocationResult> {
        return this.toolInvocation.performToolInvocation(sessionId, toolCall, loopDetector, executionMode, callableTools, turnContext);
    }

    private executionCoordinator(): SessionExecutionCoordinator {
        return this.sessionExecution ??= new SessionExecutionCoordinator(this.sessions, {
            ownerId: this.uuid.generate(),
            maxPending: DefaultAgentRuntime.MAX_PENDING_SESSION_TURNS
        });
    }

    private async acquireSessionTurnLock(sessionId: string): Promise<() => void> {
        return this.executionCoordinator().enter(sessionId);
    }

    override registerHookFunction(stage: AgentLifecycleHookStage, hook: AgentFunctionHookDefinition): void { this.hooks.register(stage, hook); }
    override unregisterHookFunction(stage: AgentLifecycleHookStage, name?: string): void { this.hooks.unregister(stage, name); }
    override getHookSummary(): Array<{ stage: AgentLifecycleHookStage; commands: string[]; functions: string[] }> { return this.hooks.summary(); }
    override reloadHooks(hooks: AgentHooksOptions): void { reloadRuntimeHooks(this, hooks, this.hookExecutor); }
    override getHooksTrustState() { return readRuntimeHooksTrust(this.options.hooksRoot); }
    override async setHooksTrust(untrust = false) { return applyRuntimeHooksTrust(this.options.hooksRoot, untrust, this.hookExecutor, this); }
    override reconnectMcpServer(serverId?: string): number { return reconnectRuntimeMcpServer(this as any, serverId); }
    override applyMcpServers(servers: any[]) { return applyRuntimeMcpServers(this as any, servers); }
    transformTools(editor: (actor: import('../tools/ToolRegistry').ToolTransformEditor) => void): number { return this.toolRegistry.transform(editor); } get plugins(): PluginController | undefined { return this.pluginController; }
    async listArtifacts(sessionId: string): Promise<ArtifactManifest[]> { return this.fileAdapter ? this.saveArtifacts().list(await this.resolveSessionWorkspace(sessionId)) : []; }
    async getArtifact(sessionId: string, id: string): Promise<ArtifactManifest | undefined> { return this.fileAdapter ? this.saveArtifacts().get(await this.resolveSessionWorkspace(sessionId), id) : undefined; }
    async readArtifact(sessionId: string, id: string, path?: string): Promise<import('../artifacts/ArtifactStore').ArtifactReadResult | undefined> { return this.fileAdapter ? this.saveArtifacts().read(await this.resolveSessionWorkspace(sessionId), id, path) : undefined; }
    private saveArtifacts(): ArtifactStore { return this.artifactProvider ??= new ArtifactStore(this.fileAdapter!); }
    listPermissionRules(sessionId?: string): import('../permissions/PermissionEngine').PermissionRule[] { return this.toolApprovalManager?.listPermissionRules?.(sessionId) ?? []; }

    inspectPermission(toolName: string, input: any, sessionId?: string): import('../permissions/PermissionEngine').PermissionDecision | undefined { return this.toolApprovalManager?.inspectPermission?.(toolName, input, sessionId); }

    async ensureSessionTitle(sessionId: string): Promise<string | undefined> { return this.postTurn.ensureSessionTitle(sessionId); }

    async refreshSessionSummary(sessionId: string): Promise<string | undefined> { return this.postTurn.refreshSessionSummary(sessionId); }
    override async getTokenBudgetState(sessionId: string): Promise<TokenBudgetScopeState[]> { return this.tokenUsageController.getState(sessionId); }
    override async getSessionExecutionState(sessionId: string): Promise<import('./AgentRuntime').AgentSessionExecutionState> { return describeSessionExecutionState(sessionId, this.executionCoordinator(), this.sessions); }
    private resolveApprovalManager(approvalManager?: ApprovalManager): ApprovalManager | undefined {
        return resolveRuntimeApprovalManager({
            approvalManager,
            required: this.resolveApprovalRequired().value,
            autoReview: this.resolveApprovalAutoReview().value,
            options: this.options,
            app: this.app,
            uuid: this.uuid,
            clock: this.clock
        });
    }

    private getRecentMessages(messages: AgentMessage[], currentUserMessageId: string): AgentMessage[] {
        const recentLimit = this.options.session?.recentMessages ?? defaultAgentOptions.session!.recentMessages!;
        return getRecentMessagesFromWindow(messages, currentUserMessageId, recentLimit);
    }

    private alignSliceStartToToolRound(messages: AgentMessage[], sliceStart: number): number {
        return alignSliceStart(messages, sliceStart);
    }

    protected createMessage(
        role: AgentMessage['role'],
        content: string,
        name?: string,
        toolCallId?: string,
        metadata?: Record<string, any>,
        parts?: AgentMessagePart[]
    ): AgentMessage {
        return {
            id: `${Date.now()}-${Math.random()}`,
            role,
            content,
            parts: normalizeAgentMessageParts(parts),
            name,
            toolCallId,
            createdAt: Date.now(),
            metadata
        };
    }
}
