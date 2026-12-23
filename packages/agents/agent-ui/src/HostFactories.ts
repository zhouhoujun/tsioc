import type { AgentMessage, AgentTurnMessageInput, SandboxMode } from '@tsdi/agent';
import type { ApprovalRequest, CommandOutputEntry, PendingAttachment } from './AgentSessionState';
import type { RuntimeHost } from './RuntimeCommands';
import type { SessionOpenHost } from './SessionOpen';
import { previewTheme } from './ThemePreview';
import { restoreSessionModes as restoreSessionModesView } from './SessionOpen';
import type { CommandDispatchHost } from './CommandDispatch';
import type { TurnStreamHost } from './TurnStreamController';
import type { SessionContentLoaderHost } from './SessionContentLoader';
import type { TodoPlanCommandHost } from './TodoPlanCommands';
import type { RpcCommandHost } from './RpcCommands';
import type { BackgroundTaskCommandHost } from './BackgroundTaskCommands';
import { scrollTranscript } from './TranscriptLayout'; import { syncConsoleTranscriptWindow } from './TranscriptWindowController'; import { bindConsoleWorkbench } from './Workbench';
import type { KeymapCommandHost } from './KeymapCommands';
import type { GlobalKeyInputHost } from './GlobalKeyInputController';
import type { TerminalInputHost } from './TerminalInputController';
import { handleSettingsCenterTerminalInput } from './SettingsCenterKeys';
import { handleProjectSettingsTerminalInput } from './ProjectSettingsKeys';
import type { TurnInputHost } from './TurnInputController';
import type { PromptMentionHost } from './PromptMentions';
import type { ApprovalInspectorHost } from './ApprovalCommands';
import type { SettingsPanelHost } from './SettingsCommands';
import type { ShellCommandHost } from './ShellCommands';
import type { StashCommandHost } from './StashCommands';
import type { GitSnapshotCommandHost } from './GitSnapshotCommands';
import type { ExtensionCommandHost } from './ExtensionCommands';
import type { PolicyCommandHost } from './PolicyCommands';
import type { PreferenceCommandHost } from './PreferenceCommands';export function runtimeHost(self: any): RuntimeHost {
    return {
        state: self.state,
        options: self.options,
        runtime: self.runtime,
        appRpc: self.appRpc,
        rawModeStore: self.rawModeStore,
        activeThemeName: self.activeThemeName,
        notify: (message: string) => self.notify(message), translator: self.translator,
        select: (title: string, options: any[], index: number, hint?: string, kind?: string, highlightAction?: (value: string) => void | (() => void)) => self.select(title, options, index, hint, kind, highlightAction),
        pushCommandOutput: (command: string, text: string, kind?: any, options?: any) => self.pushCommandOutput(command, text, kind, options),
        applyTheme: (name: string) => self.applyTheme(name), previewTheme: (name: string) => previewTheme(self, name),
        applyStatusline: (fields: any[]) => self.applyStatusline(fields as any),
        applyTitleFields: (fields: any[]) => self.applyTitleFields(fields as any),
        activateModelProfile: (profile: string) => self.activateModelProfile(profile),
        resolveHistoryWorkspace: () => self.resolveHistoryWorkspace(),
        getSessionSandboxMode: (sessionId: string) => self.getSessionSandboxMode(sessionId),
        getSessionAgentDelegationMode: (sessionId: string) => self.getSessionAgentDelegationMode(sessionId),
        rpcRequestContext: () => self.rpcRequestContext()
    };
}
export function keymapCommandHost(self: any): KeymapCommandHost {
    
    return {
        state: self.state,
        globalKeymap: self.globalKeymap,
        get keymapRecording() { return self.keymapRecording; },
        set keymapRecording(value) { self.keymapRecording = value; },
        persistGlobalKeymap: () => self.persistGlobalKeymap(),
        notify: (message: string) => self.notify(message), translator: self.translator,
    };
}
export function globalKeyInputHost(self: any): GlobalKeyInputHost {
    
    return {
        state: self.state,
        transcriptNavigationController: self.transcriptNavigationController,
        dismissFocusLayer: () => self.state.focusLayers.dismiss(self.transcriptNavigationController),
        handleFocusKey: (key: string) => self.state.handleFocusKey(key, self.transcriptNavigationController),
        globalKeymap: self.globalKeymap,
        get globalKeyPending() { return self.globalKeyPending; }, set globalKeyPending(value) { self.globalKeyPending = value; },
        get keymapRecording() { return self.keymapRecording; },
        set keymapRecording(value) { self.keymapRecording = value; },
        get commandPaletteQuery() { return self.commandPaletteQuery; },
        set commandPaletteQuery(value) { self.commandPaletteQuery = value; },
        isTurnInProgress: () => self.isTurnInProgress(),
        interruptTurn: () => self.interruptTurn(),
        notify: (message: string, duration?: number) => self.notify(message, duration), translator: self.translator,
        handleCommand: (value: string) => self.handleCommand(value),
        persistGlobalKeymap: () => self.persistGlobalKeymap(),
        runTimelineModeCommand: (args?: string) => self.runTimelineModeCommand(args),
        runEditorCommand: (args?: string) => self.runEditorCommand(args),
        handleIdleEscape: () => self.handleIdleEscape(),
        clearScrollback: () => self.clearScrollback(),
        toggleWhichKeyOverlay: () => self.toggleWhichKeyOverlay(),
        refreshWhichKeyBindings: () => self.refreshWhichKeyBindings(),
        toggleHealthPopover: () => self.toggleHealthPopover(),
        navigateThreadChildFirst: () => self.navigateThreadChildFirst(),
        navigateThreadCycle: (delta: 1 | -1) => self.navigateThreadCycle(delta),
        navigateThreadParent: () => self.navigateThreadParent(),
        openCommandPalette: (query?: string) => self.openCommandPalette(query),
        requestTerminalExit: (message?: string) => self.requestTerminalExit(message),
        resolveKeymapContext: () => self.resolveKeymapContext(),
        canThreadNavigate: () => self.canThreadNavigate(),
        canMessageNavigate: () => self.canMessageNavigate(),
        toggleModelFavorite: () => self.toggleModelFavorite(),
        cycleRecentModel: (delta: 1 | -1) => self.cycleRecentModel(delta),
        cycleModelVariant: () => self.cycleModelVariant(),
        queueDraft: () => self.queueDraft(), queuePriorityDraft: () => self.queuePriorityDraft(),
        cycleSessionTab: (delta: 1 | -1) => self.cycleSessionTab(delta), selectSessionTabIndex: (index: number) => self.selectSessionTabIndex(index), navigateSessionTabHistory: (delta: 1 | -1) => self.navigateSessionTabHistory(delta), reopenClosedSessionTab: () => self.reopenClosedSessionTab()
    };
}
export function terminalInputHost(self: any): TerminalInputHost {
    return {
        state: self.state,
        transcriptNavigationController: self.transcriptNavigationController,
        get closing() { return self.closing; },
        set closing(value) { self.closing = value; },
        destroyed: self.destroyed,
        get commandPaletteQuery() { return self.commandPaletteQuery; },
        set commandPaletteQuery(value) { self.commandPaletteQuery = value; },
        sshShell: self.sshShell,
        surfaceAccessor: self.surfaceAccessor,
        app: self.app, translator: self.translator,
        sessionService: self.sessionService,
        isTurnInProgress: () => self.isTurnInProgress(),
        notify: (message: string, duration?: number) => self.notify(message, duration),
        scrollMessages: (delta: number) => scrollTranscript(self.surfaceAccessor, self.transcriptNavigationController, () => self.state.syncTranscriptFollowing(), delta, () => syncConsoleTranscriptWindow(self as any)),
        getTerminalRenderedLines: () => self.getTerminalRenderedLines(),
        handleGlobalKeyInput: (raw: string) => self.handleGlobalKeyInput(raw), handleWorkbenchInput: (decoded, raw) => bindConsoleWorkbench(self).handleKey(decoded, raw, !!(self.state.selectMenu || self.state.pendingQuestion || self.state.pendingApprovals?.length || self.state.settingsCenterOpen || self.state.hasTextOverlayFocus() || self.surfaceAccessor?.isPagerOpen?.())) ?? Promise.resolve(false),
        detachSshShell: (reason: 'detached' | 'closed') => self.detachSshShell(reason),
        submit: () => self.submit(),
        queueDraft: () => self.queueDraft(),
        handleCommand: (value: string) => self.handleCommand(value),
        focusComposer: () => self.state.setMessagesFocused(false), handleSettingsCenterTerminalInput: (decoded, raw) => handleSettingsCenterTerminalInput(self as any, decoded, raw), handleProjectSettingsTerminalInput: (decoded, raw) => handleProjectSettingsTerminalInput(self as any, decoded, raw)
    };
}
export function turnInputHost(self: any): TurnInputHost {
    return {
        state: self.state,
        sessionService: self.sessionService,
        scheduler: self.scheduler,
        get draftLines() { return self.draftLines; },
        set draftLines(value) { self.draftLines = value; },
        get multilineMode() { return self.multilineMode; },
        set multilineMode(value) { self.multilineMode = value; },
        get shellMultilineMode() { return self.shellMultilineMode; },
        set shellMultilineMode(value) { self.shellMultilineMode = value; },
        get shellDraftLines() { return self.shellDraftLines; },
        set shellDraftLines(value) { self.shellDraftLines = value; },
        get editTargetMessageId() { return self.editTargetMessageId; },
        set editTargetMessageId(value) { self.editTargetMessageId = value; },
        get lastEditSessionMessageId() { return self.lastEditSessionMessageId; },
        set lastEditSessionMessageId(value) { self.lastEditSessionMessageId = value; },
        get editDismissedAt() { return self.editDismissedAt; },
        set editDismissedAt(value) { self.editDismissedAt = value; },
        getActiveTurnRun: (sessionId: string) => self.turnRuntime.runFor(sessionId),
        setActiveTurnRun: (sessionId: string, run?: Promise<void> | null) => self.turnRuntime.setRun(sessionId, run),
        isTurnInProgress: () => self.isTurnInProgress(),
        notifyBusyState: (message?: string) => self.notifyBusyState(message),
        enrichPromptWithMentions: (input: string) => self.enrichPromptWithMentions(input),
        buildTurnMessageInput: (prompt: string, attachments: PendingAttachment[]) => self.buildTurnMessageInput(prompt, attachments),
        consumePendingTurnModelProfile: () => self.consumePendingTurnModelProfile(),
        persistInputHistory: () => self.persistInputHistory(),
        clearStreamingMessageState: (sessionId?: string) => self.clearStreamingMessageState(sessionId),
        updateTerminalTitle: () => self.updateTerminalTitle(),
        runTurnStream: (prompt: string, assistantMessage: AgentMessage, message?: AgentTurnMessageInput, profile?: string) => self.runTurnStream(prompt, assistantMessage, message, profile),
        ensureMessageAtTail: (messageId: string) => self.ensureMessageAtTail(messageId),
        advanceProviderWizard: (value: string) => self.advanceProviderWizard(value),
        notify: (message: string, duration?: number) => self.notify(message, duration), translator: self.translator,
        handleShellBang: (value: string) => self.handleShellBang(value),
        handleCommand: (value: string) => self.handleCommand(value),
        interruptTurn: () => self.interruptTurn(),
        isSteerModeEnabled: () => self.isSteerModeEnabled(),
        isQueueModeEnabled: () => self.isQueueModeEnabled(),
        enqueuePrompt: (input: string) => self.enqueuePrompt(input),
        openSession: (sessionId?: string, options?: { persistCurrentHistory?: boolean; fresh?: boolean }) => self.openSession(sessionId, options),
        resolveMentionDisplayFiles: (input: string) => self.resolveMentionDisplayFiles(input),
        refreshTurnArtifacts: () => self.refreshTurnArtifacts(),
        refreshSessions: () => self.refreshSessions().catch(() => undefined),
        drainQueuedPrompts: (sessionId: string) => self.drainQueuedPrompts(sessionId),
        translate: self.translator ? (key: string, params?: Record<string, any>) => self.translator!.translate(key, params) : undefined,
        consumeApprovalFeedback: () => self.consumeApprovalFeedback?.() ?? Promise.resolve(false), consumeReviewComment: () => self.consumeReviewComment?.() ?? Promise.resolve(false),
        hasApprovalFeedback: () => !!self.state.approvalFeedbackRequestId, hasReviewComment: () => !!self.state.reviewCommentTarget
    };
}
export function promptMentionHost(self: any): PromptMentionHost {
    return {
        state: self.state,
        mentionCatalog: self.mentionCatalog,
        workspaceMentionsProvider: self.workspaceMentionsProvider,
        resolveApps: () => self.resolveApps()
    };
}
export function approvalInspectorHost(self: any): ApprovalInspectorHost {
    return {
        state: self.state, translator: self.translator,
        notify: (message: string) => self.notify(message),
        select: (title: string, opts: any[], index: number, hint?: string) => self.select(title, opts, index, hint),
        selectApprovalRequest: (requests: ApprovalRequest[], index: number) => self.selectApprovalRequest(requests, index),
        applyApprovalDecision: (decision: 'approve' | 'deny', requestId: string) => self.applyApprovalDecision(decision, requestId),
        refreshPendingApprovals: () => self.refreshPendingApprovals(),
        copyFocusedTextActionHandler: (text: string, label: string) => self.copyFocusedTextActionHandler(text, label)
    };
}
export {
    settingsPanelHost,
    shellCommandHost,
    stashCommandHost,
    gitSnapshotCommandHost,
    extensionCommandHost,
    policyCommandHost,
    preferenceCommandHost,
    sessionOpenHost,
    commandDispatchHost,
    turnStreamHost,
    sessionContentLoaderHost,
    todoPlanCommandHost,
    rpcCommandHost,
    backgroundTaskCommandHost
} from './CommandHostFactories';
