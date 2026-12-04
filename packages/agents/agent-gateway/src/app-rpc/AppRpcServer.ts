import * as path from 'path';
import { applySessionWorkspace } from './workspace-session';
import { addHostWorkspaceRoot, listHostWorkspaceRoots, removeHostWorkspaceRoot, writeWorkspaceRootsFile } from './workspace-roots';
import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { buildAgentAppRpcCapabilities } from './capabilities';
import { UuidGenerator } from '@tsdi/core';
import { AGENT_OPTIONS, AgentOptions, AgentRuntime, AuditSink, CompactionHistoryStore, defaultAgentOptions, DelegationGraphStore, diffHarnessProfiles, MemoryStore, ProjectMemoryService, ReviewFindingsStore, SessionStore, SummaryQualityStore, TimelineHistoryStore, CommandExchangeStore, ApprovalManager, ToolRegistry, TurnDiagnosticsStore, WeaknessMiner, normalizeAgentRpcRequestMeta, COMMAND_EXCHANGE_STORE, BACKGROUND_TASK_HISTORY_STORE, BackgroundTaskHistoryStore, ExchangeMetrics, AGENT_WORKSPACE_TRUST } from '@tsdi/agent';
import { AGENT_MODEL_CONFIG_WRITER, GATEWAY_CONFIG } from '../tokens';
import { SessionOwnerStore } from '../auth/SessionOwnerStore';
import { SessionHandler } from '../api/SessionHandler';
import { EventHandler } from '../api/EventHandler';
import {
    cancelBackgroundTasks,
    cancelCodingTask,
    getBackgroundTask,
    getCodingTask,
    getCodingTaskDiff,
    invokeCodingTask,
    listBackgroundTasks,
    retryFailedCodingTask,
    rollbackCodingTask
} from './tasks-rpc';
import {
    getDelegationChildren,
    getDelegationLineage,
    getDelegationList,
    getDelegationTree
} from './delegation-rpc';
import {
    clearReviewGate,
    getReviewGateStatus,
    loadReviewAnnotations,
    saveReviewAnnotations,
    setReviewGate,
    writeReviewConclusions
} from './review-annotations-rpc';
import {
    getReviewRun,
    listReviewRuns,
    reviewDiff,
    saveReviewRun
} from './review-rpc';
import {
    currentHarnessProfile,
    diffHarnessProfilesView,
    listHarnessProfiles,
    listRejectedActions,
    retryRejectedAction,
    runHarnessAudit
} from './harness-rpc';
import {
    answerQuestion,
    cancelTurn,
    compactSession,
    listQuestionResponses,
    runTurn
} from './turn-rpc';
import {
    streamTurn as streamTurnRpc
} from './turn-stream-rpc';
import {
    createGoal,
    createSession,
    forkSession,
    getAppState,
    getGoal,
    getInputHistory,
    linkGoal,
    putInputHistory,
    updateGoalStatus
} from './bootstrap-rpc';
import {
    decideApproval,
    listApprovals
} from './approvals-rpc';
import {
    activateModelProfile,
    addModelProvider,
    listModelProfiles,
    testProvider
} from './models-rpc';
import {
    addProjectMemory,
    listMemory,
    listProjectMemory,
    putMemory,
    removeProjectMemory,
    searchMemory
} from './memory-rpc';
import {
    appendCommandOutput,
    createCommandOutputRecordId,
    clearCommandOutput,
    getCommandOutput,
    listCommandOutput,
    replayCommandOutput
} from './command-output-rpc';
import {
    createGitStepSnapshot,
    createSessionSection,
    createSessionShare,
    createSessionSnapshot,
    deleteSession as deleteSessionRpc,
    deleteSessionSection,
    deleteSessionSnapshot,
    diffGitStepSnapshot,
    exportSession,
    getSessionArchetype,
    getSessionDelegationMode,
    getSessionMessages,
    getSessionPlanMode,
    getSessionSandboxMode,
    listFileSnapshots,
    listGitStepSnapshots,
    listSessionArchetypes as listSessionArchetypesRpc,
    listSessionProjects,
    listSessionSections,
    listSessionShares,
    listSessionSnapshots,
    listSessionThreads,
    listSessions,
    moveSessionSection,
    queryNav,
    redoFile,
    renameSessionSection,
    restoreSessionSnapshot,
    revertGitStepSnapshot,
    revokeSessionShare,
    searchSessions,
    setSessionArchetype,
    setSessionArchived,
    setSessionDelegationMode,
    setSessionPinned,
    setSessionPlanMode,
    setSessionSandboxMode,
    setSessionTitle,
    undoFile,
    unrevertGitStepSnapshot
} from './sessions-rpc';
import {
    appendCommandExchange,
    getCompactionHistoryStats,
    getCompactionHistoryTrend,
    getEventHistory as getEventHistoryRpc,
    getExchangeMetrics as getExchangeMetricsRpc,
    getSummaryQualityStats,
    getSummaryQualityTrend,
    getTurnDiagnosticsStats,
    getTurnDiagnosticsTrend,
    getUsageStats,
    listAudit,
    listCompactionHistory,
    listSummaryQuality,
    listTurnDiagnostics,
    queryCommandExchange,
    queryTimeline,
    replayCommandExchange,
    replayTimeline
} from './observability-rpc';
import {
    applyCloudTask,
    cancelCloudTask,
    getCloudTask,
    listCloudTasks,
    submitCloudTask
} from './cloud-rpc';
import {
    cancelAudioSession,
    endAudioSession,
    feedAudioChunk,
    getAudioStatus,
    startAudioSession
} from './audio-rpc';
import { AppRpcError, AppRpcRequest, AppRpcRequestContext, AppRpcResponse, AppRpcTransportMessage } from '../contracts/AppRpc';
import { AudioSessionHandler, AudioSessionState } from '../audio';
import { SessionShareStore } from '../share/SessionShareStore';
import { CloudTaskQueue } from '../cloud/CloudTaskQueue';
import { QuestionStore } from './QuestionStore';
import { toAppRpcError } from './rpcError';
import { createErrorResponse, requireSessionId, requireString } from './request-helpers';
import { resolveAgentRpcContract, type AgentRpcRuntime } from './rpc-contracts';
import { ToolInvokeHost, invokeToolWithWorkspaceTrust } from './tool-invoke';
import { SessionAggregationDeps, listCodingTasks } from './session-aggregation';
@Injectable()
export class AppRpcServer {
    constructor(
        private runtime: AgentRuntime,
        private uuid: UuidGenerator,
        private sessions: SessionStore,
        private memory: MemoryStore,
        private tools: ToolRegistry,
        private owners: SessionOwnerStore,
        private sessionHandler: SessionHandler,
        private events: EventHandler,
        @Inject(AGENT_OPTIONS, { defaultValue: defaultAgentOptions }) private options: AgentOptions = defaultAgentOptions,
        @Optional() @Inject(AuditSink) private audit?: AuditSink | null,
        @Optional() @Inject(ApprovalManager) private approvalManager?: ApprovalManager | null,
        @Optional() @Inject(SummaryQualityStore) private summaryQuality?: SummaryQualityStore | null,
        @Optional() @Inject(CompactionHistoryStore) private compactionHistory?: CompactionHistoryStore | null,
        @Optional() @Inject(TurnDiagnosticsStore) private turnDiagnostics?: TurnDiagnosticsStore | null,
        @Optional() @Inject(DelegationGraphStore) private delegation?: DelegationGraphStore | null,
        @Optional() @Inject(WeaknessMiner) private weaknessMiner?: WeaknessMiner | null,
        @Optional() @Inject(ReviewFindingsStore) private reviewFindings?: ReviewFindingsStore | null,
        @Optional() @Inject(AudioSessionHandler) private audio?: AudioSessionHandler | null,
        @Optional() @Inject(SessionShareStore) private shares?: SessionShareStore | null,
        @Optional() @Inject(CloudTaskQueue) private cloudTasks?: CloudTaskQueue | null,
        @Optional() @Inject(ProjectMemoryService) private projectMemory?: ProjectMemoryService | null,
        @Optional() @Inject(TimelineHistoryStore) private timeline?: TimelineHistoryStore | null,
        @Optional() @Inject(COMMAND_EXCHANGE_STORE) private commandExchange?: CommandExchangeStore | null,
        @Optional() @Inject(QuestionStore) private questionStore?: QuestionStore | null,
        @Optional() private onQuestionAnswered?: ((questionId: string, sessionId: string, answer?: string, dismissed?: boolean) => void | Promise<void>) | null,
        @Optional() @Inject(BACKGROUND_TASK_HISTORY_STORE) private backgroundTaskStore?: BackgroundTaskHistoryStore | null,
        @Optional() @Inject(ExchangeMetrics) private exchangeMetrics?: ExchangeMetrics | null, @Optional() @Inject(AGENT_WORKSPACE_TRUST) private workspaceTrust?: import('@tsdi/agent').AgentWorkspaceTrustResolver | null, @Optional() @Inject(AGENT_MODEL_CONFIG_WRITER) private persistModelConfig?: ((model: any) => void) | null, @Optional() @Inject(GATEWAY_CONFIG) private gatewayConfig?: import('../contracts/GatewayConfig').GatewayConfig | null
    ) {
    }

    protected readonly audioStatesBySession = new Map<string, AudioSessionState>();
    protected readonly questionResponses = new Map<string, { questionId: string; sessionId: string; status: 'answered' | 'dismissed'; answer?: string; updatedAt: number }>();

    async handlePayload(payload: AppRpcRequest | AppRpcRequest[], context: AppRpcRequestContext = {}): Promise<AppRpcResponse | AppRpcResponse[] | null> {
        if (Array.isArray(payload)) {
            if (!payload.length) {
                return {
                    jsonrpc: '2.0',
                    id: null,
                    error: {
                        code: -32600,
                        message: 'Invalid Request'
                    }
                };
            }
            const responses: AppRpcResponse[] = [];
            for (const request of payload) {
                const response = await this.handle(request, context);
                if (response) {
                    responses.push(response);
                }
            }
            return responses.length ? responses : null;
        }
        return this.handle(payload, context);
    }

    async handle(request: AppRpcRequest, context: AppRpcRequestContext = {}): Promise<AppRpcResponse | null> {
        if (!request || request.jsonrpc !== '2.0' || typeof request.method !== 'string' || !request.method.trim()) {
            throw new AppRpcError(-32600, 'Invalid Request');
        }

        const id = request.id ?? null;
        const method = request.method.trim();

        try {
            const requestContext = { ...context, requestMeta: normalizeAgentRpcRequestMeta(request.meta) };
            const result = await this.dispatch(method, request.params ?? {}, requestContext);
            if (request.id === undefined) {
                return null;
            }
            return {
                jsonrpc: '2.0',
                id,
                result,
                ...(requestContext.requestMeta ? { meta: requestContext.requestMeta } : {})
            };
        } catch (error: any) {
            const rpcError = error instanceof AppRpcError ? error : toAppRpcError(error);
            if (request.id === undefined) {
                return null;
            }
            return {
                jsonrpc: '2.0',
                id,
                error: {
                    code: rpcError.code,
                    message: rpcError.message,
                    data: rpcError.data
                }
            };
        }
    }

    async *streamPayload(payload: AppRpcRequest, context: AppRpcRequestContext = {}): AsyncGenerator<AppRpcTransportMessage, void, void> {
        const request = payload;
        const requestMeta = normalizeAgentRpcRequestMeta(request?.meta);
        const requestContext = { ...context, requestMeta };
        if (!request || request.jsonrpc !== '2.0' || typeof request.method !== 'string' || !request.method.trim()) {
            yield createErrorResponse(request?.id, new AppRpcError(-32600, 'Invalid Request'));
            return;
        }
        if (request.method.trim() !== 'run.turn_stream') {
            const response = await this.handle(request, requestContext);
            if (response) {
                yield response;
            }
            return;
        }

        try {
            for await (const message of this.streamTurn(request, requestContext)) {
                yield requestMeta ? { ...message, meta: requestMeta } : message;
            }
        } catch (error: any) {
            if (request.id === undefined) {
                return;
            }
            const response = createErrorResponse(request.id, error instanceof AppRpcError ? error : toAppRpcError(error));
            yield requestMeta ? { ...response, meta: requestMeta } : response;
        }
    }

    private async dispatch(method: string, params: any, context: AppRpcRequestContext): Promise<any> {
        const contract = resolveAgentRpcContract(method);
        if (contract) {
            return contract.handler({ params, context, runtime: this.runtime as unknown as AgentRpcRuntime, host: this, authorize: id => this.ensureSessionAccess(id, context) });
        }
        throw new AppRpcError(-32601, `Method '${method}' not found`);
    }

    buildCapabilities(): any {
        return buildAgentAppRpcCapabilities();
    }

    private async createSession(params: any, context: AppRpcRequestContext): Promise<any> {
        return createSession(this as any, params, context);
    }

    private async createGoal(params: any, context: AppRpcRequestContext): Promise<any> {
        return createGoal(this as any, params, context);
    }

    private async getGoal(params: any, context: AppRpcRequestContext): Promise<any> {
        return getGoal(this as any, params, context);
    }

    private async linkGoal(params: any, context: AppRpcRequestContext): Promise<any> {
        return linkGoal(this as any, params, context);
    }

    private async updateGoalStatus(params: any, context: AppRpcRequestContext, status: 'active' | 'completed'): Promise<any> {
        return updateGoalStatus(this as any, params, context, status);
    }

    private async forkSession(params: any, context: AppRpcRequestContext): Promise<any> {
        return forkSession(this as any, params, context);
    }

    private async getAppState(params: any, context: AppRpcRequestContext): Promise<any> {
        return getAppState(this as any, params, context);
    }

    private async getInputHistory(params: any, context: AppRpcRequestContext): Promise<string[]> {
        return getInputHistory(this as any, params, context);
    }

    private async putInputHistory(params: any, context: AppRpcRequestContext): Promise<{ workspace: string; entries: string[] }> {
        return putInputHistory(this as any, params, context);
    }

    private async listCommandOutput(params: any, context: AppRpcRequestContext): Promise<any> {
        return listCommandOutput(this as any, params, context);
    }

    private async appendCommandOutput(params: any, context: AppRpcRequestContext): Promise<{ id: string }> {
        return appendCommandOutput(this as any, params, context);
    }

    private async getCommandOutput(params: any, context: AppRpcRequestContext): Promise<any> {
        return getCommandOutput(this as any, params, context);
    }

    private async clearCommandOutput(params: any, context: AppRpcRequestContext): Promise<{ removed: number }> {
        return clearCommandOutput(this as any, params, context);
    }

    private async replayCommandOutput(params: any, context: AppRpcRequestContext): Promise<any> {
        return replayCommandOutput(this as any, params, context);
    }

    private async listSessions(params: any, context: AppRpcRequestContext): Promise<any[]> {
        return listSessions(this as any, params, context);
    }

    private async listSessionProjects(params: any, context: AppRpcRequestContext): Promise<any[]> {
        return listSessionProjects(this as any, params, context);
    }

    private async listSessionThreads(params: any, context: AppRpcRequestContext): Promise<any[]> {
        return listSessionThreads(this as any, params, context);
    }

    private async queryNav(params: any, context: AppRpcRequestContext): Promise<any> {
        return queryNav(this as any, params, context);
    }

    private async getSessionMessages(params: any, context: AppRpcRequestContext): Promise<any> {
        return getSessionMessages(this as any, params, context);
    }

    private async listSessionSections(params: any, context: AppRpcRequestContext): Promise<any> {
        return listSessionSections(this as any, params, context);
    }

    private async createSessionSection(params: any, context: AppRpcRequestContext): Promise<any> {
        return createSessionSection(this as any, params, context);
    }

    private async renameSessionSection(params: any, context: AppRpcRequestContext): Promise<any> {
        return renameSessionSection(this as any, params, context);
    }

    private async moveSessionSection(params: any, context: AppRpcRequestContext): Promise<any> {
        return moveSessionSection(this as any, params, context);
    }

    private async deleteSessionSection(params: any, context: AppRpcRequestContext): Promise<any> {
        return deleteSessionSection(this as any, params, context);
    }

    private async searchSessions(params: any, context: AppRpcRequestContext): Promise<any> {
        return searchSessions(this as any, params, context);
    }

    private async deleteSession(sessionId: string, context: AppRpcRequestContext): Promise<any> {
        return deleteSessionRpc(this as any, sessionId, context);
    }

    private async setSessionTitle(params: any, context: AppRpcRequestContext): Promise<any> {
        return setSessionTitle(this as any, params, context);
    }

    private async setSessionPinned(params: any, context: AppRpcRequestContext): Promise<any> {
        return setSessionPinned(this as any, params, context);
    }

    private async setSessionArchived(params: any, context: AppRpcRequestContext): Promise<any> {
        return setSessionArchived(this as any, params, context);
    }

    private async createSessionShare(params: any, context: AppRpcRequestContext): Promise<any> {
        return createSessionShare(this as any, params, context);
    }

    private async revokeSessionShare(params: any, context: AppRpcRequestContext): Promise<any> {
        return revokeSessionShare(this as any, params, context);
    }

    private async listSessionShares(params: any, context: AppRpcRequestContext): Promise<any> {
        return listSessionShares(this as any, params, context);
    }

    private async createSessionSnapshot(params: any, context: AppRpcRequestContext): Promise<any> {
        return createSessionSnapshot(this as any, params, context);
    }

    private async listSessionSnapshots(params: any, context: AppRpcRequestContext): Promise<any> {
        return listSessionSnapshots(this as any, params, context);
    }

    private async restoreSessionSnapshot(params: any, context: AppRpcRequestContext): Promise<any> {
        return restoreSessionSnapshot(this as any, params, context);
    }

    private async deleteSessionSnapshot(params: any, context: AppRpcRequestContext): Promise<any> {
        return deleteSessionSnapshot(this as any, params, context);
    }

    private async createGitStepSnapshot(params: any, context: AppRpcRequestContext): Promise<any> {
        return createGitStepSnapshot(this as any, params, context);
    }

    private async listGitStepSnapshots(params: any, context: AppRpcRequestContext): Promise<any> {
        return listGitStepSnapshots(this as any, params, context);
    }

    private async diffGitStepSnapshot(params: any, context: AppRpcRequestContext): Promise<any> {
        return diffGitStepSnapshot(this as any, params, context);
    }

    private async revertGitStepSnapshot(params: any, context: AppRpcRequestContext): Promise<any> {
        return revertGitStepSnapshot(this as any, params, context);
    }

    private async unrevertGitStepSnapshot(params: any, context: AppRpcRequestContext): Promise<any> {
        return unrevertGitStepSnapshot(this as any, params, context);
    }

    private async exportSession(params: any, context: AppRpcRequestContext): Promise<any> {
        return exportSession(this as any, params, context);
    }

    private async setSessionPlanMode(params: any, context: AppRpcRequestContext): Promise<any> {
        return setSessionPlanMode(this as any, params, context);
    }

    private async getSessionPlanMode(params: any, context: AppRpcRequestContext): Promise<any> {
        return getSessionPlanMode(this as any, params, context);
    }

    private listSessionArchetypes() {
        return listSessionArchetypesRpc(this as any);
    }

    private async setSessionArchetype(params: any, context: AppRpcRequestContext): Promise<any> {
        return setSessionArchetype(this as any, params, context);
    }

    private async getSessionArchetype(params: any, context: AppRpcRequestContext): Promise<any> {
        return getSessionArchetype(this as any, params, context);
    }

    private async setSessionSandboxMode(params: any, context: AppRpcRequestContext): Promise<any> {
        return setSessionSandboxMode(this as any, params, context);
    }

    private async getSessionSandboxMode(params: any, context: AppRpcRequestContext): Promise<any> {
        return getSessionSandboxMode(this as any, params, context);
    }

    private async setSessionDelegationMode(params: any, context: AppRpcRequestContext): Promise<any> {
        return setSessionDelegationMode(this as any, params, context);
    }

    private async getSessionDelegationMode(params: any, context: AppRpcRequestContext): Promise<any> {
        return getSessionDelegationMode(this as any, params, context);
    }

    private async listFileSnapshots(params: any, context: AppRpcRequestContext): Promise<any> {
        return listFileSnapshots(this as any, params, context);
    }

    private async undoFile(params: any, context: AppRpcRequestContext): Promise<any> {
        return undoFile(this as any, params, context);
    }

    private async redoFile(params: any, context: AppRpcRequestContext): Promise<any> {
        return redoFile(this as any, params, context);
    }

    private async runTurn(params: any, context: AppRpcRequestContext): Promise<any> {
        return runTurn(this as any, params, context);
    }

    private async answerQuestion(params: any, context: AppRpcRequestContext): Promise<any> {
        return answerQuestion(this as any, params, context);
    }

    private async listQuestionResponses(params: any, context: AppRpcRequestContext): Promise<any> {
        return listQuestionResponses(this as any, params, context);
    }

    private async compactSession(params: any, context: AppRpcRequestContext): Promise<any> {
        return compactSession(this as any, params, context);
    }

    private async cancelTurn(params: any, context: AppRpcRequestContext): Promise<any> {
        return cancelTurn(this as any, params, context);
    }

    private async submitCloudTask(params: any, context: AppRpcRequestContext): Promise<any> {
        return submitCloudTask(this as any, params, context);
    }

    private listCloudTasks(context: AppRpcRequestContext): any {
        return listCloudTasks(this as any, context);
    }

    private getCloudTask(params: any, context: AppRpcRequestContext): any {
        return getCloudTask(this as any, params, context);
    }

    private async cancelCloudTask(params: any, context: AppRpcRequestContext): Promise<any> {
        return cancelCloudTask(this as any, params, context);
    }

    private applyCloudTask(params: any, context: AppRpcRequestContext): any {
        return applyCloudTask(this as any, params, context);
    }

    private async listApprovals(params: any, context: AppRpcRequestContext): Promise<any> {
        return listApprovals(this as any, params, context);
    }

    private async decideApproval(params: any, context: AppRpcRequestContext, approve: boolean): Promise<any> {
        return decideApproval(this as any, params, context, approve);
    }

    private async *streamTurn(request: AppRpcRequest, context: AppRpcRequestContext): AsyncGenerator<AppRpcTransportMessage, void, void> {
        yield* streamTurnRpc(this as any, request, context);
    }

    private async activateTool(params: any, context: AppRpcRequestContext): Promise<any> {
        const sessionId = requireSessionId(params);
        const name = requireString(params?.name, 'tools.activate name');
        await this.ensureSessionAccess(sessionId, context);
        const activated = await this.tools.activateTool(sessionId, name);
        return { sessionId, name, activated };
    }

    private async invokeTool(params: any, context: AppRpcRequestContext): Promise<any> {
        return invokeToolWithWorkspaceTrust(this as unknown as ToolInvokeHost, params, context);
    }

    private listModelProfiles(): any[] {
        return listModelProfiles(this as any);
    }

    private async activateModelProfile(params: any, context: AppRpcRequestContext): Promise<any> {
        return activateModelProfile(this as any, params, context);
    }

    private addModelProvider(params: any): any {
        return addModelProvider(this as any, params);
    }

    private async testProvider(params: any, context: AppRpcRequestContext): Promise<any> {
        return testProvider(this as any, params, context);
    }

    private async listMemory(params: any, context: AppRpcRequestContext): Promise<any> {
        return listMemory(this as any, params, context);
    }

    private async putMemory(params: any, context: AppRpcRequestContext): Promise<any> {
        return putMemory(this as any, params, context);
    }

    private async searchMemory(params: any, context: AppRpcRequestContext): Promise<any> {
        return searchMemory(this as any, params, context);
    }

    private async listProjectMemory(params: any, context: AppRpcRequestContext): Promise<any> {
        return listProjectMemory(this as any, params, context);
    }

    private async addProjectMemory(params: any, context: AppRpcRequestContext): Promise<any> {
        return addProjectMemory(this as any, params, context);
    }

    private async removeProjectMemory(params: any, context: AppRpcRequestContext): Promise<any> {
        return removeProjectMemory(this as any, params, context);
    }

    private async getEventHistory(sessionId: string, context: AppRpcRequestContext): Promise<any> {
        return getEventHistoryRpc(this as any, sessionId, context);
    }

    private async queryTimeline(params: any, context: AppRpcRequestContext): Promise<any> {
        return queryTimeline(this as any, params, context);
    }

    private async replayTimeline(params: any, context: AppRpcRequestContext): Promise<any> {
        return replayTimeline(this as any, params, context);
    }

    private async queryCommandExchange(params: any, context: AppRpcRequestContext): Promise<any> {
        return queryCommandExchange(this as any, params, context);
    }

    private async replayCommandExchange(params: any, context: AppRpcRequestContext): Promise<any> {
        return replayCommandExchange(this as any, params, context);
    }

    private async appendCommandExchange(params: any, context: AppRpcRequestContext): Promise<any> {
        return appendCommandExchange(this as any, params, context);
    }

    private async getExchangeMetrics(params: any): Promise<any> {
        return getExchangeMetricsRpc(this as any);
    }

    private async listAudit(params: any, context: AppRpcRequestContext): Promise<any> {
        return listAudit(this as any, params, context);
    }

    private async listSummaryQuality(params: any, context: AppRpcRequestContext): Promise<any> {
        return listSummaryQuality(this as any, params, context);
    }

    private async getSummaryQualityStats(params: any, context: AppRpcRequestContext): Promise<any> {
        return getSummaryQualityStats(this as any, params, context);
    }

    private async getSummaryQualityTrend(params: any, context: AppRpcRequestContext): Promise<any> {
        return getSummaryQualityTrend(this as any, params, context);
    }

    private async getUsageStats(params: any, context: AppRpcRequestContext): Promise<any> {
        return getUsageStats(this as any, params, context);
    }

    private async listCompactionHistory(params: any, context: AppRpcRequestContext): Promise<any> {
        return listCompactionHistory(this as any, params, context);
    }

    private async getCompactionHistoryStats(params: any, context: AppRpcRequestContext): Promise<any> {
        return getCompactionHistoryStats(this as any, params, context);
    }

    private async getCompactionHistoryTrend(params: any, context: AppRpcRequestContext): Promise<any> {
        return getCompactionHistoryTrend(this as any, params, context);
    }

    private async listTurnDiagnostics(params: any, context: AppRpcRequestContext): Promise<any> {
        return listTurnDiagnostics(this as any, params, context);
    }

    private async getTurnDiagnosticsStats(params: any, context: AppRpcRequestContext): Promise<any> {
        return getTurnDiagnosticsStats(this as any, params, context);
    }

    private async getTurnDiagnosticsTrend(params: any, context: AppRpcRequestContext): Promise<any> {
        return getTurnDiagnosticsTrend(this as any, params, context);
    }

    private async getAudioStatus(params: any, context: AppRpcRequestContext): Promise<any> {
        return getAudioStatus(this as any, params, context);
    }

    private async startAudioSession(params: any, context: AppRpcRequestContext): Promise<any> {
        return startAudioSession(this as any, params, context);
    }

    private async feedAudioChunk(params: any, context: AppRpcRequestContext): Promise<any> {
        return feedAudioChunk(this as any, params, context);
    }

    private async endAudioSession(params: any, context: AppRpcRequestContext): Promise<any> {
        return endAudioSession(this as any, params, context);
    }

    private async cancelAudioSession(params: any, context: AppRpcRequestContext): Promise<any> {
        return cancelAudioSession(this as any, params, context);
    }

    private async runHarnessAudit(params: any, context: AppRpcRequestContext): Promise<any> {
        return runHarnessAudit(this as any, params, context);
    }

    private async listRejectedActions(params: any, context: AppRpcRequestContext): Promise<any> {
        return listRejectedActions(this as any, params, context);
    }

    private async retryRejectedAction(params: any, context: AppRpcRequestContext): Promise<any> {
        return retryRejectedAction(this as any, params, context);
    }

    private async listHarnessProfiles(params: any, context: AppRpcRequestContext): Promise<any> {
        return listHarnessProfiles(this as any);
    }

    private async currentHarnessProfile(params: any, context: AppRpcRequestContext): Promise<any> {
        return currentHarnessProfile(this as any);
    }

    private async diffHarnessProfiles(params: any, context: AppRpcRequestContext): Promise<any> {
        return diffHarnessProfilesView(this as any, params);
    }

    private async getDelegationTree(params: any, context: AppRpcRequestContext): Promise<any> {
        return getDelegationTree(this as any, params, context);
    }

    private async getDelegationLineage(params: any, context: AppRpcRequestContext): Promise<any> {
        return getDelegationLineage(this as any, params, context);
    }

    private async getDelegationChildren(params: any, context: AppRpcRequestContext): Promise<any> {
        return getDelegationChildren(this as any, params, context);
    }

    private async getDelegationList(params: any, context: AppRpcRequestContext): Promise<any> {
        return getDelegationList(this as any, params, context);
    }

    private async reviewDiff(params: any, context: AppRpcRequestContext): Promise<any> {
        return reviewDiff(this as any, params, context);
    }

    private async listReviewRuns(params: any, context: AppRpcRequestContext): Promise<any> {
        return listReviewRuns(this as any, params, context);
    }

    private async getReviewRun(params: any, context: AppRpcRequestContext): Promise<any> {
        return getReviewRun(this as any, params, context);
    }

    private async saveReviewRun(params: any, context: AppRpcRequestContext): Promise<any> {
        return saveReviewRun(this as any, params, context);
    }

    private aggregationDeps(context: AppRpcRequestContext): SessionAggregationDeps {
        return {
            authorize: sessionId => this.ensureSessionAccess(sessionId, context),
            requireSessionId: params => requireSessionId(params),
            readTodoPlan: async sessionId => {
                // Pass the workspace explicitly: `LocalToolRegistry.invoke`
                // otherwise loads the whole session just to resolve it, and the
                // project aggregation reads every session (~100ms each).
                const output = await this.tools.invoke('todo', undefined, sessionId, context.principalId, this.resolveWorkspace());
                return Array.isArray(output?.todos) ? output.todos : [];
            },
            listCodingTasks: async sessionId => {
                const output = await this.invokeCodingTask(sessionId, { action: 'list' }, context);
                return Array.isArray(output?.tasks) ? output.tasks : [];
            }
        };
    }

    private async getCodingTask(params: any, context: AppRpcRequestContext): Promise<any> {
        return getCodingTask(this as any, params, context);
    }

    private async getCodingTaskDiff(params: any, context: AppRpcRequestContext): Promise<any> {
        return getCodingTaskDiff(this as any, params, context);
    }

    private async rollbackCodingTask(params: any, context: AppRpcRequestContext): Promise<any> {
        return rollbackCodingTask(this as any, params, context);
    }

    private async cancelCodingTask(params: any, context: AppRpcRequestContext): Promise<any> {
        return cancelCodingTask(this as any, params, context);
    }

    private async retryFailedCodingTask(params: any, context: AppRpcRequestContext): Promise<any> {
        return retryFailedCodingTask(this as any, params, context);
    }

    private async listBackgroundTasks(params: any, context: AppRpcRequestContext): Promise<any> {
        return listBackgroundTasks(this as any, params, context);
    }

    private async getBackgroundTask(params: any, context: AppRpcRequestContext): Promise<any> {
        return getBackgroundTask(this as any, params, context);
    }

    private async cancelBackgroundTasks(params: any, context: AppRpcRequestContext): Promise<any> {
        return cancelBackgroundTasks(this as any, params, context);
    }

    private async invokeCodingTask(sessionId: string, input: Record<string, any>, context: AppRpcRequestContext): Promise<any> {
        return invokeCodingTask(this as any, sessionId, input, context);
    }

    private async ensureSessionAccess(
        sessionId: string,
        context: AppRpcRequestContext,
        options?: { createIfMissing?: boolean; }
    ): Promise<void> {
        try {
            await this.owners.authorize(sessionId, context.principalId, options);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (message === 'Forbidden') {
                throw new AppRpcError(-32003, 'Forbidden', { sessionId });
            }
            if (message.includes('not found')) {
                throw new AppRpcError(-32004, `Session '${sessionId}' not found`);
            }
            throw error;
        }
    }

    private async setSessionWorkspace(sessionId: string, requested?: string): Promise<void> {
        return applySessionWorkspace(this as any, sessionId, requested);
    }

    private listWorkspaceRoots(): string[] { return listHostWorkspaceRoots(this as any); }
    private addWorkspaceRoot(requested: string): Promise<string[]> { return addHostWorkspaceRoot(this as any, requested); }
    private removeWorkspaceRoot(requested: string): Promise<string[]> { return removeHostWorkspaceRoot(this as any, requested); }
    private saveWorkspaceRoots(roots: string[]): void { writeWorkspaceRootsFile(this.gatewayConfig?.workspaceRootsFile, roots); }

    private resolveWorkspace(): string {
        const uiConsole = this.options.ui?.console as Record<string, any> | undefined;
        const workspace = String(uiConsole?.workspace || '').trim();
        // Workspace is an agent-side concern: when no workspace is configured,
        // fall back to the agent process's current working directory so input
        // history (and session workspace) is naturally scoped per launch
        // directory, mirroring shell up-arrow history behavior.
        return workspace || process.cwd();
    }

    private resolveHistoryRequestWorkspace(params: any): string {
        const requested = typeof params?.workspace === 'string' && params.workspace.trim()
            ? params.workspace.trim()
            : '';
        if (requested) {
            return requested;
        }
        return this.resolveWorkspace();
    }

    private getProjectTrustStatus(params: any, _context: AppRpcRequestContext): any {
        const workspace = typeof params?.workspace === 'string' && params.workspace.trim()
            ? params.workspace.trim()
            : this.resolveWorkspace();
        const store = this.resolveTrustedProjectStore();
        if (!store) {
            return { workspace, trusted: false, storePath: undefined };
        }
        const status = store.isTrusted(workspace);
        return { workspace, trusted: status.trusted, storePath: status.storePath };
    }

    private setProjectTrust(params: any, _context: AppRpcRequestContext): any {
        const workspace = typeof params?.workspace === 'string' && params.workspace.trim()
            ? params.workspace.trim()
            : this.resolveWorkspace();
        const store = this.resolveTrustedProjectStore();
        if (!store) {
            throw new AppRpcError(-32000, 'Trusted project store is unavailable (no agent root configured).');
        }
        if (params?.untrust === true) {
            const removed = store.untrust(workspace);
            return { workspace, trusted: !removed, storePath: store.storePathFor(workspace) };
        }
        store.trust(workspace);
        return { workspace, trusted: true, storePath: store.storePathFor(workspace) };
    }

    private resolveTrustedProjectStore(): import('@tsdi/agent').TrustedProjectStore | null {
        const root = (this.options as any).trustedProjectsRoot as string | undefined;
        if (!root) {
            return null;
        }
        const nodePath = require('path') as typeof import('path');
        const nodeFs = require('fs') as typeof import('fs');
        const fileAdapter = {
            isAbsolute: (p: string) => nodePath.isAbsolute(p),
            normalize: (p: string) => nodePath.normalize(p),
            join: (...p: string[]) => nodePath.join(...p),
            resolve: (...p: string[]) => nodePath.resolve(...p),
            extname: (p: string) => nodePath.extname(p),
            existsSync: (p: string) => nodeFs.existsSync(p),
            read: (p: string, o?: any) => nodeFs.createReadStream(p, o),
            find: async () => null,
            readText: async (p: string, e?: any) => (await nodeFs.promises.readFile(p, e)).toString(),
            readTextSync: (p: string, e?: any) => nodeFs.readFileSync(p, e).toString(),
            readJSON: async (p: string) => JSON.parse(nodeFs.readFileSync(p, 'utf-8')),
            readJSONSync: (p: string) => JSON.parse(nodeFs.readFileSync(p, 'utf-8')),
            writeText: async (p: string, c: string) => { nodeFs.writeFileSync(p, c); },
            mkdir: async (p: string, o?: { recursive?: boolean }) => { nodeFs.mkdirSync(p, o); },
            remove: async (p: string, o?: { recursive?: boolean; force?: boolean }) => { nodeFs.rmSync(p, o); },
            stat: async () => null,
            list: async () => []
        };
        const TrustedProjectStore = require('@tsdi/agent').TrustedProjectStore as new (options: any) => import('@tsdi/agent').TrustedProjectStore;
        return new TrustedProjectStore({ fileAdapter, root });
    }

    private async saveReviewAnnotations(params: any, context: AppRpcRequestContext): Promise<{ ok: boolean }> {
        return saveReviewAnnotations(this as any, params, context);
    }

    private async loadReviewAnnotations(params: any, context: AppRpcRequestContext): Promise<Record<string, Record<string, any>> | null> {
        return loadReviewAnnotations(this as any, params, context);
    }

    private async setReviewGate(params: any, context: AppRpcRequestContext): Promise<{ ok: boolean; taskId: string }> {
        return setReviewGate(this as any, params, context);
    }

    private async clearReviewGate(params: any, context: AppRpcRequestContext): Promise<{ ok: boolean }> {
        return clearReviewGate(this as any, params, context);
    }

    private async getReviewGateStatus(params: any, context: AppRpcRequestContext): Promise<{ active: boolean; taskId?: string }> {
        return getReviewGateStatus(this as any, params, context);
    }

    private async writeReviewConclusions(params: any, context: AppRpcRequestContext): Promise<{ ok: boolean; key: string }> {
        return writeReviewConclusions(this as any, params, context);
    }

    private requireSessionId(params: any): string { return requireSessionId(params); }

    private requireString(value: unknown, field: string): string { return requireString(value, field); }

}
