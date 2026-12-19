// Command handler context extracted from AgentConsoleCommandHandlers (P7 ratchet).

import type {
    AgentConsoleApprovalRequest,
    AgentConsoleCommandOutputEntry,
    AgentConsolePendingAttachment,
    AgentConsoleSelectOption,
    AgentConsoleSessionItem,
    AgentConsoleSessionState
} from './AgentConsoleSessionState';
import type { AgentConsoleSessionService } from './AgentConsoleSessionService';
import type { AgentMessage, NavFilter, NavSelection } from '@tsdi/agent';
import { formatAgentUiNotice, type AgentUiTranslator } from './agent-ui.i18n';
export interface CommandHandlerContext {
    translator?: AgentUiTranslator | null;
    /** Request-scoped cancellation signal. Handlers may forward it to async ports. */
    readonly abortSignal?: AbortSignal;
    readonly transcriptNavigationController: { setFocused(focused: boolean): void };
    /** Execute another slash command through the console dispatcher. */
    executeCommand?(command: string): Promise<boolean>;
    openWorkbench?(): Promise<void>;
    /** Open the workspace project settings dialog (shared schema with the Web form). */
    openProjectSettings?(): Promise<void>;
    /** Persist workspace-scoped console settings (used by /highlights). */
    persistSettings?(patch: Record<string, any>): Promise<void>;
    /** Extra toolsets whose deferred schemas are compacted (`/tools compact`). */
    readToolCompactionToolsets?(): string[];
    /** Individual deferred tools whose schemas are compacted. */
    readToolCompactionTools?(): string[];
    /** Toggle one toolset's schema compaction live, persist and refresh the budget. */
    setToolsetCompaction?(toolset: string, compacted: boolean): Promise<void>;
    /** Toggle one deferred tool's schema compaction live, persist and refresh the budget. */
    setToolCompaction?(target: string, compacted: boolean, kind: 'toolset' | 'tool'): Promise<void>;
    /** Tool ports used by management actions (spawn worker / cancel task). */
    activateTool?(name: string): Promise<boolean>;
    invokeTool?(name: string, input: any, workspace?: string): Promise<any>;
    // ── state access ──
    readonly state: {
        readonly sessionId: string;
        readonly sessions: AgentConsoleSessionItem[];
        readonly projects: Array<{ key: string; label: string; sessionCount: number; lastActive?: number }>;
        readonly threads: Array<{ key: string; label: string; sessionCount: number; lastActive?: number; sections?: any[] }>;
        readonly sections: Array<{ id: string; label: string; createdAt: number }>;
        readonly messages: Array<{ id: string; role: string; content: string; sectionId?: string }>;
        readonly tools: any[];
        readonly referenceItems: Array<{ alias: string; path: string; description?: string; repository?: string; branch?: string; error?: string }>;
        readonly toolSchemaReport: { count: number; chars: number; estimatedTokens: number; total?: number; compacted?: number } | undefined;
        readonly toolRuns: any[];
        readonly pendingAttachments: AgentConsolePendingAttachment[];
        readonly notice: string;
        readonly input: string;
        readonly workspace: string;
        readonly status: string;
        readonly provider: string;
        readonly model: string;
        /** Terminal columns (0/undefined on hosts that let the strip wrap). */
        readonly tabStripColumns?: number;
        readonly terminalRows?: number;
        /** Dialog body rows available above the composer (0/undefined when unbounded). */
        readonly maxOverlayVisibleLines?: number;
        readonly planTodos: any[];
        readonly reviewFileSections: any[];
        readonly reviewOpen: boolean;
        readonly worktreeCommand?: (request: import('./AgentConsoleWorktreeCommands').AgentConsoleWorktreeRequest) => Promise<import('./AgentConsoleWorktreeCommands').AgentConsoleWorktreeResult>;
        readonly restartAction?: (sessionId: string) => void;
        readonly pairAction?: () => Promise<{ url?: string; urls?: string[]; qr?: string; code?: string; expiresAt?: number } | null>;
        readonly reviewFileAnnotations: Record<string, any>;
        readonly reviewLineComments: any[];
        loadReviewLineComments(): Promise<void>;
        saveReviewLineComment(input: Record<string, any>): Promise<boolean>;
        deleteReviewLineComment(id: string): Promise<boolean>;
        readonly consoleOptions: { selectHint?: string };
        toggleSidebar(): void;
        readonly commandHints: string[];
        readonly pendingQuestionQueue: Array<Record<string, any>>;
        readonly queuedPromptCount: number;
        readonly remoteCenters?: import('./AgentConsoleRemoteCenterConfig').AgentConsoleRemoteCenter[];
        readonly crossSessionMessages?: boolean;

        // setters
        setInput(value: string, cursor?: number): void;
        setNotice(message: string): void;
        /**
         * Append a local (non-model) row to the end of the timeline. Command
         * results that have no dialog affordance (browser `/web`) print here
         * so the transcript, not a popup, owns the output.
         */
        appendMessage?(message: AgentMessage): void;
        setTitle(title: string): void;
        setSessionsFocused(focused: boolean): void;
        setToolsFocused(focused: boolean): void;
        setApprovalsFocused(focused: boolean): void;
        setJobsFocused(focused: boolean): void;
        setTasksFocused(focused: boolean): void;
        setToolRunsFocused(focused: boolean): void;
        setProjectsFocused(focused: boolean): void;
        closeMessageDetail(): void;
        closeReview(): void;
        closeGitSnapshotDetail(): void;
        openTextOverlay(kind: string, lines: string[], visibleLines?: number, back?: () => void, pairing?: { qr?: string; links: string[] }): void;
        toggleCommandOutputs(): void;
        setPendingApprovals(pending: AgentConsoleApprovalRequest[]): void;
        getReviewAnnotationSummary(): string[];
        approveAllReviewFiles(): void;
        clearAllReviewAnnotations(): void;
        clearReviewFileAnnotation(): void;
        getReviewExportReport(): string[];
        computeFileRiskScore(section: any): { score: number; level: string };
        setReviewFileAnnotation(status: 'approved' | 'rejected', comment?: string): void;
        setSessions(sessions: AgentConsoleSessionItem[]): void;
        setProjects(projects: Array<{ key: string; label: string; sessionCount: number; lastActive?: number }>): void;
        setThreads(threads: any[]): void;
        setProjectContext(): void;
        setNavFilter(filter?: NavFilter): void;
        setNavSelection(selection?: NavSelection): void;
        setNavViewScroll(viewId: string, scroll: number): void;
    };

    // ── UI primitives ──
    notify(message: string, duration?: number): void;
    pushCommandOutput(command: string, text: string, kind?: AgentConsoleCommandOutputEntry['kind']): void;
    select(title: string, options: AgentConsoleSelectOption[], selectedIndex?: number, hint?: string, kind?: string): Promise<string | undefined>;

    // ── transcript pager (base-layer surface owns the mechanics) ──
    openPager(query?: string): boolean;
    closePager(): boolean;

    // ── turn state ──
    isTurnInProgress(): boolean;
    notifyBusyState(): void;

    // ── session management ──
    readonly sessionService: AgentConsoleSessionService | null | undefined;
    readonly appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null;
    readonly runtime?: {
        listFileSnapshots?(sessionId: string): Array<Record<string, any>>;
        undoFileChange?(sessionId: string): Promise<Record<string, any> | null>;
    } | null;
    rpcRequestContext?(): any;
    openSession(sessionId?: string, options?: { persistCurrentHistory?: boolean; fresh?: boolean; missing?: boolean; scoped?: boolean }): Promise<void>;
    refreshSessions(): Promise<void>;
    refreshCurrentSections(): Promise<void>;
    refreshThreadTodoPlan(): Promise<void>;
    loadThreadCodingTasks(): Promise<any[]>;

    // ── terminal ──
    readonly workspace: string;
    updateTerminalTitle(): void;
    requestTerminalExit(message: string): Promise<void>;
    closingSessionMessage(): string;

    // ── delegated command methods ──
    runInitCommand(args: string): Promise<void>;
    runPlanCommand(args: string): Promise<void>;
    runArchetypeCommand(args: string): Promise<void>;
    runVimCommand(args: string): Promise<void>;
    runKeymapCommand(args: string): Promise<void>;
    runPermissionsCommand(args: string): Promise<void>;
    runStatusCommand(): Promise<void>;
    runCdCommand(args: string): void | Promise<void>;
    runGoalCommand(args: string): Promise<void>;
    runUndoCommand(): Promise<void>;
    runRedoCommand(): Promise<void>;
    runExportCommand(args: string): Promise<boolean>;
    runImportCommand(args: string): Promise<boolean>;
    runAttachCommand(args: string): Promise<boolean>;
    runSkillsCommand(args: string): Promise<boolean>;
    runMcpCommand(args: string): Promise<boolean>;
    runPluginsCommand(args: string): Promise<boolean>;
    runAppsCommand(args: string): Promise<boolean>;
    runSshCommand(args: string): Promise<void>;
    runThemeCommand(args: string): Promise<boolean>;
    runThinkingCommand(args: string): Promise<boolean>;
    runDisplayCommand(args: string): Promise<boolean>;
    runLayoutCommand(args: string): Promise<boolean>;
    runTimelineModeCommand(args?: string): Promise<boolean>;
    runRawModeCommand(args: string): Promise<boolean>;
    runStashCommand(args: string): Promise<boolean>;
    runQueueCommand(args?: string): Promise<boolean>;
    runSteerCommand(args?: string): Promise<boolean>;
    runActivityCommand(args?: string): Promise<boolean>;
    runGotoCommand(args?: string): Promise<boolean>;
    runStatuslineCommand(args: string): Promise<boolean>;
    runHooksCommand(args?: string): Promise<boolean>;
    runMemoriesCommand(args: string): Promise<boolean>;
    runFastCommand(args: string): Promise<boolean>;
    runPersonalityCommand(args: string): Promise<boolean>;
    runDebugConfigCommand(): Promise<boolean>;
    runSettingsCommand(args?: string): Promise<boolean>;
    runYoloCommand(args: string): Promise<boolean>;
    runFeedbackCommand(): Promise<boolean>;
    runBackgroundTasksCommand(args: string): Promise<boolean>;
    runIdeCommand(args: string): Promise<boolean>;
    runEditorCommand(args: string): Promise<boolean>;
    runShareCommand(args: string): Promise<boolean>;
    runUnshareCommand(args: string): Promise<boolean>;
    runTitleCommand(args: string): Promise<boolean>;
    runGitSnapshotsCommand(args: string): Promise<void>;
    runApproveRetryCommand(): Promise<boolean>;
    runReloadCommand(): Promise<boolean>;

    // ── coding task methods ──
    openScheduledJobsDashboard(args: string): Promise<boolean>;
    openCodingTaskInspector(args: string): Promise<boolean>;
    openThreadCodingTaskReviewSelector(): Promise<boolean>;
    openCodingTaskReview(arg: string): Promise<boolean>;
    openCodingTaskReviewSelector(): Promise<boolean>;
    openWorktreeDiff(args: string): Promise<boolean>;
    retryFailedCodingTask(args: string): Promise<boolean>;
    rollbackCodingTask(args: string): Promise<boolean>;

    // ── review / quality / diagnostics ──
    openSummaryQualityRecords(provider?: string): Promise<boolean>;
    openSummaryQualityTrend(provider?: string, bucketSize?: number, maxBuckets?: number): Promise<boolean>;
    parseSummaryQualityTrendArgs(args: string): { provider?: string; bucketSize?: number; maxBuckets?: number };
    formatSummaryQualityAggregate(aggregate: Record<string, any>): string;
    openCompactionHistory(args: string): Promise<boolean>;
    openCompactionHistoryTrend(sessionId?: string, bucketSize?: number, maxBuckets?: number): Promise<boolean>;
    parseCompactionHistoryTrendArgs(args: string): { sessionId?: string; bucketSize?: number; maxBuckets?: number };
    openTurnDiagnostics(sessionId?: string): Promise<boolean>;
    openTurnDiagnosticsList(sessionId?: string): Promise<boolean>;
    openTurnDiagnosticsTrend(sessionId?: string, bucketSize?: number, maxBuckets?: number): Promise<boolean>;
    parseTurnDiagnosticsTrendArgs(args: string): { sessionId?: string; bucketSize?: number; maxBuckets?: number };
    openDelegationTree(sessionId?: string, status?: string, depth?: number): Promise<boolean>;
    openDelegationLineage(sessionId?: string): Promise<boolean>;
    openDelegationList(sessionId?: string): Promise<boolean>;
    runDelegationModeCommand(args: string): Promise<void>;
    openHarnessAudit(sessionId?: string): Promise<boolean>;
    openHarnessProfile(sub?: string): Promise<boolean>;
    openHarnessTree(sessionId?: string): Promise<boolean>;
    openHarnessList(sessionId?: string): Promise<boolean>;
    runHarnessStopCommand(taskId: string): Promise<boolean>;

    // ── voice ──
    handleVoiceCommand(arg: string): Promise<boolean>;

    // ── approvals ──
    getPendingApprovals(sessionId: string): Promise<AgentConsoleApprovalRequest[]>;
    applyApprovalDecision(decision: 'approve' | 'deny', requestId: string): Promise<boolean>;

    // ── copy / search ──
    copyFocusedTextActionHandler(text: string, label: string): Promise<void>;
    searchSessionContent(query: string, sessions: AgentConsoleSessionItem[]): Promise<Map<string, { count: number; snippet: string }>>;
    activateSelectedToolActionHandler(toolName: string): Promise<void>;

    // ── session navigation ──
    resolveSessionProjectKey(session: AgentConsoleSessionItem): string;
    resolveSessionThreadKey(session: AgentConsoleSessionItem): string;

    // ── menu / multiline ──
    handleMenuSelection(value: string): Promise<void>;
    submitMultilineDraft(): Promise<void>;

    // ── mutable internal fields ──
    multilineMode: boolean;
    draftLines: string[];
    shellMultilineMode: boolean;
    shellDraftLines: string[];

    // ── git diff review ──
    openGitDiffReview(base?: string): Promise<boolean>;
    runGitDiffReviewAnalysis(base?: string): Promise<boolean>;
    listReviewFindings(commit?: string): Promise<boolean>;
    showReviewRun(id?: string): Promise<boolean>;

    // ── model / usage ──
    openModelSwitcher(): Promise<void>;
    openModelRouteSwitcher(): Promise<void>;
    activateModelProfile(profileName: string): Promise<void>;
    activateModelRoute(routeName: string): Promise<void>;
    saveModelRoute(routeName: string, target?: string): Promise<void>;
    removeModelRoute(routeName: string): Promise<void>;
    queueNextTurnModelProfile(profileName: string): Promise<void>;
    startProviderWizard(): void | Promise<void>;
    openUsage(input?: string): Promise<boolean>;
}

/** Maps live session state onto the command handler context state surface. */
export function buildCommandHandlerState(state: AgentConsoleSessionState): CommandHandlerContext['state'] {
    return {
        get sessionId() { return state.sessionId; },
        get sessions() { return state.sessions; },
        get projects() { return state.projects; },
        get threads() { return state.threads; },
        get referenceItems() { return state.referenceItems; },
        get sections() { return state.sections; },
        get messages() { return state.messages; },
        get tools() { return state.tools; },
        get toolRuns() { return state.toolRuns; },
        get pendingQuestionQueue() { return state.pendingQuestionQueue as any[]; },
        get queuedPromptCount() { return state.queuedPromptCount; },
        get pendingAttachments() { return state.pendingAttachments; },
        get notice() { return state.notice; },
        get input() { return state.input; },
        get workspace() { return state.workspace; },
        get status() { return state.status; },
        get provider() { return state.provider; },
        get model() { return state.model; },
        get planTodos() { return state.planTodos; },
        get reviewFileSections() { return state.reviewFileSections; },
        get reviewFileAnnotations() { return state.reviewFileAnnotations; },
        get reviewOpen() { return state.reviewOpen; },
        get toolSchemaReport() { return state.toolSchemaReport; },
        get reviewLineComments() { return state.reviewLineComments; },
        loadReviewLineComments: () => state.loadReviewLineComments(),
        saveReviewLineComment: (input) => state.saveReviewLineComment(input as any),
        deleteReviewLineComment: (id) => state.deleteReviewLineComment(id),
        get worktreeCommand() { return state.worktreeCommand; },
        get restartAction() { return state.restartAction; },
        get pairAction() { return state.pairAction; },
        get consoleOptions() { return state.consoleOptions; },
        toggleSidebar() {
            if (state.webHost) state.sidebarOpen = !state.sidebarOpen;
            else state.setNotice(formatAgentUiNotice(state.translator, 'sidebarWebOnly'));
        },
        get commandHints() { return state.commandHints; },
        get remoteCenters() { return state.remoteCenters; },
        get crossSessionMessages() { return state.crossSessionMessages; },
        setInput: (v, c) => state.setInput(v, c),
        setNotice: (m) => state.setNotice(m),
        setTitle: (t) => state.setTitle(t),
        setSessionsFocused: (f) => state.setSessionsFocused(f),
        setToolsFocused: (f) => state.setToolsFocused(f),
        setApprovalsFocused: (f) => state.setApprovalsFocused(f),
        setJobsFocused: (f) => state.setJobsFocused(f),
        setTasksFocused: (f) => state.setTasksFocused(f),
        setToolRunsFocused: (f) => state.setToolRunsFocused(f),
        setProjectsFocused: (f) => state.setProjectsFocused(f),
        closeMessageDetail: () => state.closeMessageDetail(),
        closeReview: () => state.closeReview(),
        closeGitSnapshotDetail: () => state.closeGitSnapshotDetail(),
        openTextOverlay: (k, l, v, b) => state.openTextOverlay(k, l, v, b),
        appendMessage: (m) => state.appendMessage(m),
        toggleCommandOutputs: () => state.toggleCommandOutputs(),
        setPendingApprovals: (p) => state.setPendingApprovals(p),
        getReviewAnnotationSummary: () => state.getReviewAnnotationSummary(),
        approveAllReviewFiles: () => state.approveAllReviewFiles(),
        clearAllReviewAnnotations: () => state.clearAllReviewAnnotations(),
        clearReviewFileAnnotation: () => state.clearReviewFileAnnotation(),
        getReviewExportReport: () => state.getReviewExportReport(),
        computeFileRiskScore: (s) => state.computeFileRiskScore(s),
        setReviewFileAnnotation: (status, comment) => state.setReviewFileAnnotation(status, comment),
        setSessions: (s) => state.setSessions(s),
        setProjects: (p) => state.setProjects(p),
        setThreads: (t) => state.setThreads(t),
        setProjectContext: () => state.setProjectContext(),
        setNavFilter: (f) => state.setNavFilter(f),
        setNavSelection: (s) => state.setNavSelection(s),
        setNavViewScroll: (viewId, scroll) => state.setNavViewScroll(viewId, scroll),
    };
}
