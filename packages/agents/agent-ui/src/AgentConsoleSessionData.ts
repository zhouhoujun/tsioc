import type { ToastEntry } from '@tsdi/components/ui/toast';
import type { AgentMessage, AgentSessionSection, ScheduledAgentTask, NavTree, NavFilter, NavSelection, HarnessProjection, AgentConsoleCommandExecution } from '@tsdi/agent';
import type { BackgroundTaskRecord } from '@tsdi/agent-tools';
import type { ConsoleInputMode } from './AgentConsoleVim';
import type { CommandOutputStore } from './AgentConsoleCommandOutputHistory';
import type { AgentConsoleStatuslineField } from './AgentConsoleStatusline';
import type { AgentConsoleTitleField } from './AgentConsoleTitle';
import type { AgentConsoleWorkspaceMentionResolver, AgentConsoleMentionCatalogItem } from './AgentConsoleWorkspaceMentions';
import type { AgentConsoleReviewCommentTarget } from './AgentConsoleReviewCommentTypes';
import type { AgentConsoleSettingsRow } from './AgentConsoleSettingsCenter';
import type { AgentConsoleSettingsKeybinding } from './AgentConsoleSettingsKeybinds';
import type { AgentConsoleSettingsHook, AgentConsoleSettingsMcpServer, AgentConsoleSettingsPlugin, AgentConsoleSettingsSkill } from './AgentConsoleSettingsIntegrations';
import type { AgentConsoleProjectSettingsRow } from './AgentConsoleProjectSettings';
import type { AgentConsoleSettingsSectionId } from './AgentConsoleSettingsSchema';
import type { AgentConsoleSettingsApprovalRuleAction, AgentConsoleSettingsApprovalRulesView } from './AgentConsoleSettingsApprovalRulesView';
import type { AgentConsoleSettingsHookDraft } from './AgentConsoleSettingsIntegrationActions';
import type { AgentConsoleSettingsMcpServerDraft } from './AgentConsoleSettingsMcpActions';
import type { AgentConsoleSettingsToolCompactionRow, AgentConsoleSettingsToolCompactionToolRow } from './AgentConsoleToolCompaction';
import type { AgentConsoleRemoteCenter } from './AgentConsoleRemoteCenterConfig';
import type { AgentConsoleTabAttention } from './AgentConsoleTabAttention';
import type { AgentConsoleColorScheme } from './AgentConsoleSystemTheme';
import {
    AgentConsoleActivity,
    AgentConsoleApprovalRequest,
    AgentConsoleCommandOutputEntry,
    AgentConsoleContextPreparationSnapshot,
    AgentConsoleFocusLayer,
    AgentConsoleGoalSummary,
    AgentConsoleHealthItem,
    AgentConsoleOptions,
    AgentConsolePendingQuestion,
    AgentConsolePlanActionKind,
    AgentConsolePlanActionPrompt,
    AgentConsolePlanTodoItem,
    AgentConsoleProjectItem,
    AgentConsoleProviderWizardState,
    AgentConsoleReviewAnnotation,
    AgentConsoleReviewLineComment,
    AgentConsoleReviewLineCommentInput,
    AgentConsoleReviewPatchFilter,
    AgentConsoleReviewTaskItem,
    AgentConsoleReviewWorker,
    AgentConsoleSelectMenu,
    AgentConsolePendingAttachment,
    AgentConsoleQueuedPromptItem,
    AgentConsoleSessionItem,
    AgentConsoleTaskFilter,
    AgentConsoleTextOverlayState,
    AgentConsoleThreadItem,
    AgentConsoleTokenUsage,
    AgentConsoleToolItem,
    AgentConsoleToolRun,
    defaultAgentConsoleOptions
} from './AgentConsoleStateTypes';
import type { AgentConsolePastedTextPart } from './AgentConsolePastedText';
import type { AgentConsoleInputUndoSnapshot } from './AgentConsoleInputUndo';
import { AgentConsoleTheme, AgentConsoleThemeStyles, defaultAgentConsoleTheme, resolveAgentConsoleThemeStyles } from './AgentConsoleTheme';
import { defaultAgentConsoleStatusline } from './AgentConsoleStatusline';
import { defaultAgentConsoleTitle } from './AgentConsoleTitle';

/** Reactive data fields shared by the console session facade. */
export class AgentConsoleSessionData {
    /** Record a successfully executed command at the front of the palette list. */
    recordRecentCommand(command: string): boolean {
        const name = String(command || '').trim();
        if (!name.startsWith('/')) {
            return false;
        }
        const next = [name, ...this.recentCommands.filter(item => item !== name)].slice(0, 10);
        if (next.length === this.recentCommands.length && next.every((item, index) => item === this.recentCommands[index])) {
            return false;
        }
        this.recentCommands = next;
        return true;
    }

    consoleOptions: Required<AgentConsoleOptions> = defaultAgentConsoleOptions;
    messageDetailVisibleLines = defaultAgentConsoleOptions.messageDetailVisibleLines;
    markdownContentWidth = 0;
    /** Cap for scrollable overlay content so dialogs fit above the composer. */
    maxOverlayVisibleLines = 0;
    /** Terminal columns for the session tab strip; 0 on hosts that scroll it (web). */
    tabStripColumns = 0;
    /** Measured terminal rows (0 when the host cannot report them). */
    terminalRows = 0;
    sidebarOpen = false;
    /** First visible session tab when the terminal strip is scrolled; -1 follows the active tab. */
    tabWindowStart = -1;
    /** Active session id when the strip was scrolled by hand; an active change re-centers. */
    tabWindowAnchor = '';
    /** All tabs reserve a close affordance and reveal it while the tab is
     *  hovered (DOM through CSS, the TUI surface at paint time). */
    tabCloseOnHover = true;
    sessionId = 'console';
    input = '';
    /** Large pastes represented inline as placeholders until the prompt is sent. */
    pastedTextParts: AgentConsolePastedTextPart[] = [];
    inputSecret = false;
    providerWizardLabel = '';
    providerWizard?: AgentConsoleProviderWizardState;
    inputCursor = 0;
    /** Serializable focus projection shared by TUI and browser adapters. */
    focusStack: AgentConsoleFocusLayer[] = [];
    title = '';
    messages: AgentMessage[] = [];
    /** Oldest loaded message id; next prepend request uses it as cursor. */
    messagesPageCursor = '';
    /** Whether older transcript pages remain on the server. */
    messagesHasMore = false;
    /** Guards concurrent older-page requests while the user keeps scrolling. */
    messagesPageLoading = false;
    /** First mounted message while reading a long terminal viewport (-1 = tail/auto). */
    virtualWindowStart = -1;
    sections: AgentSessionSection[] = [];
    messagesFocused = false;
    /** Messages that arrived while the viewport transcript is scrolled up (0 = following latest). */
    messagesNewCount = 0;
    /** True when the platform transcript viewport is following the latest content. */
    transcriptFollowing = true;
    transcriptFollowProvider?: () => boolean;
    selectedMessageId = '';
    messageDetailOpen = false;
    expandedMessageIds: string[] = [];
    messageDetailTakesFocus = true;
    messageDetailScroll = 0;
    messageDetailColumnScroll = 0;
    timelineEventInspectorOpen = false;
    selectedTimelineEventId = '';
    timelineEventDetailScroll = 0;
    timelineEventDetailColumnScroll = 0;
    turnStartedAt = 0;
    status = 'idle';
    /** Session whose turn is currently streaming; tabs switch without waiting. */
    activeTurnSessionId = '';
    provider = '';
    /** Active model context window from the live catalog (0 = unavailable). */
    modelContextWindow = 0;
    model = '';
    modelProfile = '';
    executionState?: import('./AgentConsoleStateTypes').AgentConsoleExecutionState;
    oneShotModelProfile = '';
    planMode = false;
    activeArchetype = 'build';
    yoloMode = false; securityLevel: import('./AgentConsolePolicyCommands').AgentConsoleSecurityLevel | '' = ''; worktreeCommand?: (request: import('./AgentConsoleWorktreeCommands').AgentConsoleWorktreeRequest) => Promise<import('./AgentConsoleWorktreeCommands').AgentConsoleWorktreeResult>; textOverlayBack?: () => void; restartAction?: (sessionId: string) => void; pairAction?: () => Promise<{ url?: string; urls?: string[]; qr?: string; code?: string; expiresAt?: number } | null>; downloadSessionExport?: (result: { fileName: string; content: string; contentType?: string }) => void | Promise<void>;
    /** DOM host hook for image attachments; the terminal never sets it. */
    openImageAction?: (image: import('./AgentConsoleMessageRenderers').AgentConsoleMessageImage) => void;
    /** DOM host hook that opens the browser file picker; unset in the terminal. */
    attachAction?: () => void;
    /** DOM host hook that opens the agent picker from the composer toolbar. */
    openAgentMenuAction?: () => void | Promise<unknown>;
    /** DOM host hook that opens the model picker from the composer toolbar. */
    openModelMenuAction?: () => void | Promise<unknown>;
    /** Web goal pill action (pause/resume/clear). */
    goalAction?: (action: 'pause' | 'resume' | 'clear') => void | Promise<unknown>;
    /** Web context usage popover action: open the Context workbench. */
    openContextWorkbenchAction?: () => void | Promise<unknown>;
    /** Explicit interrupt/stop action for hosts that expose it as a control. */
    interruptAction?: () => void;
    /** Workspace default restored from settings.json (the `/permissions level` value). */
    workspaceSecurityLevel: import('./AgentConsolePolicyCommands').AgentConsoleSecurityLevel | '' = '';
    /**
     * Session-scoped `/permissions session` overrides. Switching tabs re-applies
     * the target session's entry; `/permissions level` clears the current one.
     */
    sessionSecurityLevels: Record<string, import('./AgentConsolePolicyCommands').AgentConsoleSecurityLevel> = {};
    /** Read-only remote agent centers configured in workspace settings. */
    remoteCenters: AgentConsoleRemoteCenter[] = [];
    /** Opt-in: allow /msg delivery between sessions (agent teams, default off). */
    crossSessionMessages = false;
    workspace = '';
    /** Browser host: persist a workspace switch (e.g. `/cd`, worktree) before applying it locally. */
    workspaceSwitchAction?: (workspace: string) => Promise<void> | void;
    /** True when the console runs in the browser shell (compact composer meta). */
    webHost = false;
    statusline: AgentConsoleStatuslineField[] = [...defaultAgentConsoleStatusline];
    titleFields: AgentConsoleTitleField[] = [...defaultAgentConsoleTitle];
    gitBranch = '';
    projectKey = '';
    projectLabel = '';
    projectSummary = '';
    projectSessionCount = 0;
    summaryQualityDigest = '';
    usageDigest = '';
    compactionDigest = '';
    turnDiagnosticsDigest = '';
    projects: AgentConsoleProjectItem[] = [];
    projectsFocused = false;
    threads: AgentConsoleThreadItem[] = [];
    threadsFocused = false;
    toolRunsFocused = false;
    contextPreparation?: AgentConsoleContextPreparationSnapshot | null = null;
    tasksCount = 0;
    sessions: AgentConsoleSessionItem[] = [];
    openSessionIds: string[] = [];
    sessionsFocused = false;
    selectedSessionId = '';
    tasksFocused = false;
    jobsFocused = false;
    tools: AgentConsoleToolItem[] = [];
    /** Active tool schema size, for `/tools budget` and context-cost visibility. */
    toolSchemaReport?: { count: number; chars: number; estimatedTokens: number; total?: number; compacted?: number };
    /** Configured named references (`/references`). */
    referenceItems: import('./AgentConsoleStateTypes').AgentConsoleReferenceItem[] = [];
    toolsFocused = false;
    selectedToolName = '';
    selectedToolRunIndex = 0;
    approvalsFocused = false;
    selectedApprovalId = '';
    textOverlay: AgentConsoleTextOverlayState | null = null;
    commandOutputs: AgentConsoleCommandOutputEntry[] = [];
    commandOutputsOpen = false;
    commandOutputsFilter = '';
    commandOutputsFilterMode = false;
    commandOutputsSelectedIndex = 0;
    commandExecutions: AgentConsoleCommandExecution[] = [];
    commandOutputStore: CommandOutputStore | undefined;
    reviewOpen = false;
    /** Hunk target while the composer edits a line comment from the review panel. */
    reviewCommentTarget?: AgentConsoleReviewCommentTarget;
    /** Expanded review: use the measured detail viewport instead of the compact 8-line page. */
    reviewFullscreen = false;
    gitSnapshotOpen = false;
    gitSnapshotCurrentRef = '';
    gitSnapshotDetailLines: string[] = [];
    gitSnapshotDetailScroll = 0;
    gitSnapshotDetailColumnScroll = 0;
    gitSnapshotHeaderLabel = '';
    gitSnapshotStatsLabel = '';
    reviewTask?: Record<string, any> | null;
    reviewDiff?: any | null;
    reviewWorkers: AgentConsoleReviewWorker[] = [];
    reviewTaskChoices: AgentConsoleReviewTaskItem[] = [];
    taskRecords: Record<string, any>[] = [];
    backgroundTaskFeed: BackgroundTaskRecord[] = [];
    backgroundTaskFilter: 'all' | 'running' | 'completed' | 'failed' | 'cancelled' = 'all';
    backgroundTaskQuery = '';
    harnessState: HarnessProjection | null = null;
    planTodos: AgentConsolePlanTodoItem[] = [];
    planTodoSourceSessionId = '';
    planTodoExpanded = false;
    planTodoFilter: 'all' | 'active' | 'blocked' | 'failed' = 'all';
    selectedPlanTodoIndex = -1;
    planEventSequence = 0;
    commandOutputSequence = 0;
    commandExecutionSequence = 0;
    commandExchangeSessionEpoch = 0;
    planId = '';
    planRevision = 0;
    goalSummary: AgentConsoleGoalSummary | null = null;
    planScope: 'project' | 'thread' | '' = '';
    pendingQuestion: AgentConsolePendingQuestion | null = null;
    /** Ordered multi-question queue. `pendingQuestion` projects the active (front) item. */
    pendingQuestionQueue: AgentConsolePendingQuestion[] = [];
    pendingQuestionSelectedIndex = 0;
    questionAction?: (input: { questionId: string; sessionId: string; action: 'answer' | 'dismiss'; answer?: string }) => Promise<void>;
    planMessage: AgentMessage | null = null;
    /** Ephemeral command lifecycle projections; never persisted as conversation history. */
    commandExecutionMessages: AgentMessage[] = [];
    fileChangeMessage: AgentMessage | null = null;
    selectedReviewTaskId = '';
    selectedReviewTaskCacheKey = '';
    selectedTaskFilter: AgentConsoleTaskFilter = 'all';
    selectedTaskLineageRootId = '';
    selectedReviewGroupIndex = 0;
    selectedReviewFileIndex = 0;
    selectedReviewHunkIndex = 0;
    foldedReviewHunks: Set<string> = new Set();
    selectedReviewPatchFilter: AgentConsoleReviewPatchFilter = 'all';
    reviewSideBySide = false;
    reviewFileAnnotations: Record<string, AgentConsoleReviewAnnotation> = {};
    reviewHunkAnnotations: Record<string, AgentConsoleReviewAnnotation> = {};
    reviewAnnotationCache: Record<string, Record<string, AgentConsoleReviewAnnotation>> = {};
    reviewLineComments: AgentConsoleReviewLineComment[] = [];
    reviewLineCommentsStatus: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
    reviewLineCommentsError = '';
    onReviewLineCommentsLoad?: () => Promise<void> | void;
    onReviewLineCommentSave?: (comment: AgentConsoleReviewLineCommentInput) => Promise<AgentConsoleReviewLineComment | null>;
    onReviewLineCommentDelete?: (id: string) => Promise<boolean>;
    onReviewAnnotationsPersist?: (cache: Record<string, Record<string, AgentConsoleReviewAnnotation>>) => void;
    onReviewConclusionsWriteBack?: (conclusions: { files: Record<string, AgentConsoleReviewAnnotation>; hunks: Record<string, AgentConsoleReviewAnnotation>; summary: { totalFiles: number; approvedFiles: number; rejectedFiles: number; totalHunks: number; approvedHunks: number; rejectedHunks: number } }) => void;
    onSessionReconnected?: () => void;


    scheduledTasks: ScheduledAgentTask[] = [];
    selectedScheduledTaskId = '';
    reviewDetailScroll = 0;
    reviewDetailColumnScroll = 0;
    activities: AgentConsoleActivity[] = [];
    runningTools: string[] = [];
    toolRuns: AgentConsoleToolRun[] = [];
    tokenUsage: AgentConsoleTokenUsage = {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0
    };
    turnTokenUsage: AgentConsoleTokenUsage = {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0
    };
    turnTokenUsageBase: AgentConsoleTokenUsage = {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0
    };
    inputPrompt = this.consoleOptions.inputPrompt;
    inputContinuationPrompt = this.consoleOptions.inputContinuationPrompt;
    inputPlaceholder = this.consoleOptions.inputPlaceholder;
    vimMode = this.consoleOptions.vimMode;
    inputMode: ConsoleInputMode = 'insert';
    vimBindings: Record<string, string> = {};
    vimPendingKey = '';
    inputHistoryEntries: string[] = [];
    inputHistoryIndex = -1;
    inputHistoryDraft = '';
    /** TUI composer text history (Ctrl+Z / Ctrl+Y); Web uses native textarea undo. */
    inputUndoStack: AgentConsoleInputUndoSnapshot[] = [];
    inputRedoStack: AgentConsoleInputUndoSnapshot[] = [];
    inputLocked = false;
    sshShell: { hostId: string } | null = null;
    modalPromptActive = false;
    activeTurnEventScope = '';
    lastError = '';
    notice = '';
    /** Recently executed slash commands, newest first (session-local). */
    recentCommands: string[] = [];
    /** Per-session approval overrides restored from workspace settings. */
    sessionApprovalRules: Record<string, import('@tsdi/agent').ApprovalRule[]> = {};
    /** Transient toast queue painted by the shared toast strip. */
    toasts: ToastEntry[] = [];
    pendingAttachments: AgentConsolePendingAttachment[] = [];
    /** Current session's queued prompts; rendered as composer chips (web). */
    queuedPromptItems: AgentConsoleQueuedPromptItem[] = [];
    queuedPromptCount = 0;
    showThinking = true;
    steerMode?: boolean;
    showTimestamps = true;
    showCriticalMarks = false;
    showToolOutput = true;
    showUsername = false;
    timelineViewMode: 'off' | 'compact' | 'steps' | 'verbose' = 'off';


    timelineReconnecting = false;
    timelineStale = false;
    /** Collapsed turn groups (P290): turn scope key -> collapsed. Session state only, never persisted. */
    timelineCollapsedTurns: Record<string, boolean> = {};
    timelineSeedCount = 0;
    timelineTailSeq = -1;
    commandExchangeTailSeq = -1;
    commandExchangeSeedCount = 0;
    navTree: NavTree | null = null;
    navSeedCount = 0;
    navFilter: NavFilter = {};
    navSelection?: NavSelection;
    navViewScroll: Record<string, number> = {};
    planNudgesEnabled = true;
    whichKeyVisible = false;
    whichKeyBindings: Array<{ key: string; action: string }> = [];
    whichKeyLayout: 'compact' | 'grouped' = 'compact';
    whichKeyFilterCustom = false;
    whichKeyPage = 0;
    healthPopoverVisible = false;
    healthItems: AgentConsoleHealthItem[] = [];
    rawMode = false;
    theme: AgentConsoleTheme = defaultAgentConsoleTheme;
    systemColorScheme: AgentConsoleColorScheme = 'dark';
    themeStyles: AgentConsoleThemeStyles = resolveAgentConsoleThemeStyles(defaultAgentConsoleTheme);
    customThemeNames: string[] = [];
    customThemes: Record<string, AgentConsoleTheme> = {};
    customThemeAnchors: Record<string, { bg: string; fg: string; accent: string; danger?: string; success?: string; warning?: string }> = {};
    themeCatalogErrors: string[] = [];
    /** Settings center (schema-driven page opened by `/settings`). */
    settingsCenterOpen = false;
    settingsCenterSection: AgentConsoleSettingsSectionId = 'general';
    settingsCenterQuery = '';
    settingsCenterIndex = 0;
    settingsCenterRows: AgentConsoleSettingsRow[] = [];
    settingsCenterTitle = '';
    settingsCenterMeta = '';
    settingsCenterHint = '';
    /** First visible dialog section when the section strip is paged; -1 follows the active one. */
    settingsCenterSectionStart = -1;
    settingsCenterPickAction?: (id: string) => void | Promise<void>;
    settingsCenterSectionPickAction?: (id: AgentConsoleSettingsSectionId) => void | Promise<void>;
    /** Web settings page: same schema as the overlay, rendered as a popup card. */
    settingsPageOpen = false;
    settingsPagePickAction?: (id: string) => void | Promise<void>;
    settingsPageResetAction?: (id: string) => void | Promise<void>;
    settingsPageSectionAction?: (id: AgentConsoleSettingsSectionId) => void | Promise<void>;
    settingsPageValueAction?: (id: string, value: string) => void | Promise<void>;
    settingsPageQueryAction?: (query: string) => void | Promise<void>;
    settingsPageCloseAction?: () => void | Promise<void>;
    /** Web settings page: rebind (or unbind with `null`) one effective binding. */
    settingsPageKeybindAction?: (binding: AgentConsoleSettingsKeybinding, sequence: string | null) => void | Promise<void>;
    /** Web settings page: grant (`false`) or revoke (`true`) workspace trust from the permissions card. */
    settingsPageTrustAction?: (untrust?: boolean) => void | Promise<void>;
    /** Web settings page: activate, remove or inspect one installed plugin in place. */
    settingsPagePluginAction?: (plugin: AgentConsoleSettingsPlugin, action: 'activate' | 'remove' | 'inspect') => Promise<{ id: string; lines: string[] } | null>;
    /** Expanded plugin detail on the integrations card (`null` when collapsed). */
    settingsPluginDetail: { id: string; lines: string[] } | null = null;
    /** Web settings page: read one skill's details for inline expansion. */
    settingsPageSkillInspectAction?: (skill: AgentConsoleSettingsSkill) => Promise<{ id: string; lines: string[] } | null>;
    /** Expanded skill detail on the integrations card (`null` when collapsed). */
    settingsSkillDetail: { id: string; lines: string[] } | null = null;
    /** Web settings page: grant trust for every declared lifecycle hook. */
    settingsPageHooksTrustAction?: () => Promise<void>;
    /** Web settings page: revoke trust for every declared lifecycle hook. */
    settingsPageHooksUntrustAction?: () => Promise<void>;
    /** Web settings page: add or replace one `hooks.json` declaration. */
    settingsPageHookSaveAction?: (input: AgentConsoleSettingsHookDraft) => Promise<boolean>;
    /** Web settings page: remove one `hooks.json` declaration. */
    settingsPageHookRemoveAction?: (input: { stage: string; index: number }) => Promise<boolean>;
    /** Web settings page: add or replace one MCP server in settings.json. */
    settingsPageMcpSaveAction?: (input: AgentConsoleSettingsMcpServerDraft) => Promise<boolean>;
    /** Web settings page: remove one configured MCP server. */
    settingsPageMcpRemoveAction?: (id: string) => Promise<boolean>;
    /** Web settings page: drop MCP client/tool caches so the next call reconnects. */
    settingsPageMcpReconnectAction?: (id?: string) => Promise<void>;
    /** Web settings page: toggle schema compaction for one deferred toolset. */
    settingsPageToolsetCompactAction?: (toolset: string, compacted: boolean) => Promise<void>;
    /** Web settings page: toggle schema compaction for one deferred tool. */
    settingsPageToolCompactAction?: (tool: string, compacted: boolean) => Promise<void>;
    /** Web settings page: refresh health checks and turn diagnostics in the Data card. */
    settingsPageDiagnosticsRefreshAction?: () => Promise<void>;
    /** Web settings page: reset key bindings to defaults from the Keybinds card. */
    settingsPageKeybindsResetAction?: () => Promise<void>;
    /** Web settings page: apply one workspace/session approval-rule edit. */
    settingsPageApprovalRuleAction?: (input: AgentConsoleSettingsApprovalRuleAction) => Promise<void>;
    /** Ordered workspace/session approval rules shown by the permissions card. */
    settingsApprovalRulesView: AgentConsoleSettingsApprovalRulesView | null = null;
    /**
     * Workspace trust reported by the gateway for the browser settings page
     * (`null` = unknown/unavailable). TUI keeps reading its local resolver.
     */
    settingsWorkspaceTrusted: boolean | null = null;
    /** Web settings page: binding waiting for a key press ('' when idle). */
    settingsKeybindRecordingId = '';
    /**
     * Web settings page: while a binding is recording, the browser's capture
     * key router hands the event here so shell shortcuts and modal Escape
     * cannot fire before the new sequence is captured.
     */
    settingsKeybindCaptureAction?: (event: {
        key?: string;
        ctrlKey?: boolean;
        metaKey?: boolean;
        shiftKey?: boolean;
        altKey?: boolean;
        preventDefault?(): void;
        stopPropagation?(): void;
        stopImmediatePropagation?(): void;
    }) => boolean;
    /** Web settings page: effective keybindings (keybinds section). */
    settingsKeybinds: AgentConsoleSettingsKeybinding[] = [];
    /** Web settings page: installed plugins / skills / hooks (integrations section). */
    settingsPlugins: AgentConsoleSettingsPlugin[] = [];
    settingsSkills: AgentConsoleSettingsSkill[] = [];
    settingsHooks: AgentConsoleSettingsHook[] = [];
    /** Web settings page: configured MCP servers (safe projection, no secrets). */
    settingsMcpServers: AgentConsoleSettingsMcpServer[] = [];
    /** Resolved runtime config rows for the Data section diagnostics card. */
    settingsDiagnostics: import('./AgentConsoleSettingsDiagnosticsView').AgentConsoleSettingsDiagnosticRow[] = [];
    /** Web settings page: deferred toolsets with their schema compaction switches. */
    settingsToolCompaction: AgentConsoleSettingsToolCompactionRow[] = [];
    /** Web settings page: deferred tools with their individual compaction switches. */
    settingsToolCompactionTools: AgentConsoleSettingsToolCompactionToolRow[] = [];
    /** Web settings page Data section: platform health checks (gateway/MCP/LSP/…). */
    settingsHealthItems: AgentConsoleHealthItem[] = [];
    /** Web settings page Data section: session turn diagnostics aggregate lines. */
    settingsTurnDiagnostics: string[] = [];
    /** Workspace project settings dialog (terminal form; Web uses the shared page). */
    projectSettingsOpen = false;
    projectSettingsWorkspace = '';
    projectSettingsRows: AgentConsoleProjectSettingsRow[] = [];
    projectSettingsIndex = 0;
    projectSettingsEditing = false;
    projectSettingsDraft = '';
    projectSettingsCursor = 0;
    projectSettingsBusy = false;
    projectSettingsStatus = '';
    projectSettingsError = '';
    projectSettingsHint = '';
    projectSettingsSaveAction?: () => void | Promise<void>;
    selectMenu?: AgentConsoleSelectMenu;
    pendingApprovals: AgentConsoleApprovalRequest[] = []; modelUnavailableAction?: (failure: any) => void | Promise<void>; scrollTranscriptAction?: (rows: number) => boolean; revealMessageAction?: (messageId: string) => boolean; navigateUserMessageAction?: (direction: -1 | 1) => void;
    submitAction?: () => Promise<void>;
    escapeAction?: () => boolean | Promise<boolean>;
    queueDraftAction?: () => boolean | Promise<boolean>;
    /** Load a queued prompt back into the composer (removing it from the queue). */
    queueEditAction?: (index: number) => void | Promise<void>;
    /** Drop a queued prompt without touching the composer draft. */
    queueRemoveAction?: (index: number) => void | Promise<void>;
    toggleHealthPopoverAction?: () => void | Promise<void>;
    selectMenuAction?: (value: string | undefined) => void | Promise<void>;
    copyFocusedTextAction?: (text: string, label: string) => void | Promise<void>;
    retryFailedEventAction?: (message: AgentMessage) => boolean | Promise<boolean>;
    forkMessageAction?: (message: AgentMessage) => boolean | Promise<boolean>;
    undoMessageAction?: (message: AgentMessage) => boolean | Promise<boolean>;
    activateSelectedSessionAction?: (sessionId: string) => void | Promise<void>;
    openSelectedTaskAction?: (taskId: string) => void | Promise<void>;
    cancelSelectedTaskAction?: (taskId: string) => void | Promise<void>;
    retrySelectedTaskAction?: (taskId: string) => void | Promise<void>;
    retrySelectedPlanTodoAction?: (todo: AgentConsolePlanTodoItem) => void | Promise<void>;
    planActionPrompt: AgentConsolePlanActionPrompt | null = null;
    planActionBus?: (action: AgentConsolePlanActionKind, stepId: string, payload?: Record<string, unknown>) => Promise<boolean>;
    planActionApplying = false;
    rollbackSelectedTaskAction?: (taskId: string) => void | Promise<void>;
    toggleSelectedScheduledTaskAction?: (taskId: string) => void | Promise<void>;
    cancelSelectedScheduledTaskAction?: (taskId: string) => void | Promise<void>;
    recoverSelectedScheduledTaskAction?: (taskId: string) => void | Promise<void>;
    runNowSelectedScheduledTaskAction?: (taskId: string) => void | Promise<void>;
    activateSelectedToolAction?: (toolName: string) => void | Promise<void>;
    revertGitSnapshotFromDetailAction?: () => void | Promise<void>;
    resolveApprovalAction?: (decision: 'approve' | 'deny', requestId: string) => void | Promise<void>;
    /** P1.1: request id whose rejection feedback is being typed in the composer. */
    approvalFeedbackRequestId?: string;
    /** Approve the request and auto-approve the rest of the session (`A`). */
    approvalAlwaysAllowAction?: (requestId: string) => void | Promise<void>;
    approvalAllowProjectAction?: (requestId: string) => void | Promise<void>;
    sessionTabsAction?: { select?: (id: string) => void; create?: () => void; close?: (id: string) => void; rename?: (id: string, title: string) => void };
    /** `d` in the review panel: re-fetch the diff with the next worktree scope. */
    cycleReviewScopeAction?: () => boolean | Promise<boolean>;
    /** Most-recently closed session tabs, for Ctrl+Shift+T. */
    closedSessionTabIds: string[] = [];
    /** Last-seen activity timestamp per tab; newer inactive sessions show an unread dot. */
    sessionTabSeenAt: Record<string, number> = {};
    sessionTabAttention: Record<string, AgentConsoleTabAttention | undefined> = {};
    /** Visit order of session tabs, for Ctrl+Alt+Left/Right. */
    sessionTabHistory: string[] = [];
    /** Cursor into `sessionTabHistory`; -1 before the first tab switch. */
    sessionTabHistoryIndex = -1;
    /** Guard so history navigation does not append itself as a new visit. */
    sessionTabHistoryNavigating = false;
    globalKeyInputAction?: (key: string, modifiers: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean }) => boolean | Promise<boolean>;
    injectedCommandHints: string[] = [];



    activeToolSet = new Set<string>();
    workspaceMentionResolver?: AgentConsoleWorkspaceMentionResolver;
    mentionCatalog: AgentConsoleMentionCatalogItem[] = [];
    workspaceSuggestionRequestId = 0;
    suppressSuggestionMenu = false;
    /** True once the user moved inside an open suggestion menu. */
    selectMenuTouched = false;

}
