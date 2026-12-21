import { formatAgentUiNotice } from './agent-ui.i18n';
import { readProjectApprovalAllowRules, saveProjectApprovalAllowRules } from './AgentConsoleApprovalAllowRules';
import { applyMissingSessionNotice } from './AgentConsoleSessionOpen';
import { closeAgentConsoleSessionTab } from './AgentConsoleSessionTabClose';
import { applySecurityLevel } from './AgentConsolePolicyCommands';
import { policyCommandHost } from './AgentConsoleHostFactories';
import { promptModelUnavailable } from './AgentConsoleModelAvailability';
import { applyPersistedModelProfile, cloneAgentConsoleOptions } from './AgentConsoleSettingsStore';
import { revealAgentConsoleMessage } from './AgentConsoleTranscriptLayout';
import { cycleWorktreeDiffScope } from './AgentConsoleReviewWorkflow';
import { AgentConsoleMessagesPanelComponent } from './AgentConsolePanels';
import { deleteReviewLineCommentFromSession, loadReviewLineCommentsForScope, saveReviewLineCommentToSession } from './AgentConsoleReviewCommentHandlers';
import { loadModelContextWindow } from './AgentConsoleModelCatalog';
import { runScheduledTaskNow } from './AgentConsoleScheduledTaskHandlers';
import { forkAgentConsoleMessage } from './AgentConsoleMessageFork';
import { undoAgentConsoleMessage } from './AgentConsoleMessageUndo';
import { navigateAgentConsoleUserMessage } from './AgentConsoleMessageNavigation';

/** Composition-root bootstrap boundary; all members are supplied by AgentConsoleComponent. */
export interface AgentConsoleBootstrapHost {
    [key: string]: any;
}

export async function bootstrapConsole(host: AgentConsoleBootstrapHost): Promise<void> {
        host.options = cloneAgentConsoleOptions(host.options); host.state.referenceItems = Object.entries(host.options?.references || {}).map(([alias, ref]: [string, any]) => ({ alias, path: ref?.path, description: ref?.description, repository: ref?.repository, branch: ref?.branch, error: ref?.error }));
        host.state.toolPayloadLoader = async (toolCallId: string) => { if (!host.appRpc) { return ''; } try { const res: any = await host.appRpc.request('session.tool_payload', { sessionId: host.state.sessionId, toolCallId }); return String(res?.text || ''); } catch { return ''; } };
        host.state.submitAction = host.submitActionHandler; host.state.escapeAction = () => host.handleWizardEscape();
        host.state.interruptAction = () => { void host.interruptTurn(); };
        host.state.openAgentMenuAction = () => host.handleCommand('/agents');
        host.state.openModelMenuAction = () => host.handleCommand('/model');
        host.state.goalAction = (action: 'pause' | 'resume' | 'clear') => host.handleCommand('/goal ' + action);
        host.state.questionAction = host.appRpc
            ? async (input: any) => { await host.appRpc!.request('question.answer', input); }
            : undefined;
        host.state.queueDraftAction = () => host.queueDraft(); host.state.toggleHealthPopoverAction = () => host.toggleHealthPopover();
        host.state.queueEditAction = (index: number) => host.editQueuedPrompt(index);
        host.state.queueRemoveAction = (index: number) => host.removeQueuedPrompt(index);
        host.state.copyFocusedTextAction = host.copyFocusedTextActionHandler;
        host.state.retryFailedEventAction = (message: any) => host.retryFailedEventHandler(message);
        host.state.forkMessageAction = (message: any) => forkAgentConsoleMessage(host as any, message);
        host.state.undoMessageAction = (message: any) => undoAgentConsoleMessage(host as any, message);
        host.state.activateSelectedSessionAction = host.activateSelectedSessionActionHandler;
        host.state.openSelectedTaskAction = host.openSelectedTaskActionHandler;
        host.state.cancelSelectedTaskAction = host.cancelSelectedTaskActionHandler;
        host.state.retrySelectedTaskAction = host.retrySelectedTaskActionHandler;
        host.state.retrySelectedPlanTodoAction = host.retrySelectedPlanTodoActionHandler;
        host.state.rollbackSelectedTaskAction = host.rollbackSelectedTaskActionHandler;
        host.state.toggleSelectedScheduledTaskAction = host.toggleSelectedScheduledTaskActionHandler;
        host.state.cancelSelectedScheduledTaskAction = host.cancelSelectedScheduledTaskActionHandler;
        host.state.recoverSelectedScheduledTaskAction = host.recoverSelectedScheduledTaskActionHandler;
        host.state.runNowSelectedScheduledTaskAction = async (taskId: string) => {
            if (taskId) {
                await runScheduledTaskNow(host.codingTaskCtx(), taskId);
            }
        };
        host.state.activateSelectedToolAction = host.activateSelectedToolActionHandler;
        host.state.revertGitSnapshotFromDetailAction = () => host.revertGitSnapshotFromDetail();
        host.state.resolveApprovalAction = host.resolveApprovalActionHandler; host.state.modelUnavailableAction = (failure: any) => promptModelUnavailable(host.modelCtx(), failure); host.state.scrollTranscriptAction = (rows: number) => host.surfaceAccessor?.scrollViewport?.(rows) ?? false;
        host.state.revealMessageAction = (messageId: string) => {
            const attempt = () => revealAgentConsoleMessage(
                host.componentRef?.hostView?.query?.(AgentConsoleMessagesPanelComponent)?.instance,
                host.surfaceAccessor,
                () => host.state.syncTranscriptFollowing(),
                messageId
            );
            if (!attempt()) {
                Promise.resolve().then(attempt);
            }
            return true;
        };
        host.state.navigateUserMessageAction = (direction: -1 | 1) => navigateAgentConsoleUserMessage(host as any, direction);
        host.state.sessionTabsAction = { select: (id: string) => void host.openSession(id, { background: true }), create: () => void host.openSession(), close: (id: string) => { void closeAgentConsoleSessionTab({ state: host.state, translator: host.translator, isTurnInProgress: () => host.isTurnInProgress(), notifyBusyState: (message: string) => host.notifyBusyState(message), openSession: sessionId => host.openSession(sessionId, { background: true }) }, id).then(() => (host.sessionUiState.forget(id), host.workbench.forgetSession(id))); }, rename: (id: string, title: string) => { const service = host.sessionService; if (!service?.setSessionTitle) { return; } void Promise.resolve(service.setSessionTitle(id, title, host.rpcRequestContext?.())).then(() => { if (id === host.state.sessionId) { host.state.setTitle?.(title); } return host.refreshSessions?.(id); }).catch(() => undefined); } };
        host.state.cycleReviewScopeAction = typeof (host as any).reviewCtx === 'function'
            ? () => cycleWorktreeDiffScope((host as any).reviewCtx())
            : undefined;
        host.state.approvalAlwaysAllowAction = async (requestId: string) => { (host.resolvedApprovalManager as any)?.setAutoApprove?.(true); await host.resolveApprovalActionHandler('approve', requestId); host.notify(formatAgentUiNotice(host.translator, 'approvalAlwaysAllowed')); };
        host.state.approvalAllowProjectAction = async (requestId: string) => {
            const approval = (host.state.pendingApprovals || []).find((item: any) => item.id === requestId);
            const toolName = String(approval?.toolName || '').trim();
            if (toolName) {
                const current = await readProjectApprovalAllowRules(host);
                const rules = current.includes(toolName) ? current : [...current, toolName].slice(-50);
                await saveProjectApprovalAllowRules(host, rules);
            }
            await host.resolveApprovalActionHandler('approve', requestId);
            host.notify(formatAgentUiNotice(host.translator, 'approvalAlwaysAllowedProject', { tool: toolName || 'tool' }));
        };
        host.state.globalKeyInputAction = (key: string, modifiers: any) => host.handleBrowserGlobalKeyInput(key, modifiers);
host.state.onReviewAnnotationsPersist = (cache: any) => host.saveReviewAnnotationsCacheToDisk(cache);
        host.state.onReviewConclusionsWriteBack = (conclusions: any) => host.writeReviewConclusionsToMemory(conclusions);
        const reviewCtx = () => typeof host.reviewCtx === 'function' ? host.reviewCtx() : null;
        host.state.onReviewLineCommentsLoad = () => reviewCtx() ? loadReviewLineCommentsForScope(reviewCtx()) : Promise.resolve();
        host.state.onReviewLineCommentSave = (comment: any) => reviewCtx() ? saveReviewLineCommentToSession(reviewCtx(), comment) : Promise.resolve(null);
        host.state.onReviewLineCommentDelete = (id: string) => reviewCtx() ? deleteReviewLineCommentFromSession(reviewCtx(), id) : Promise.resolve(false);
        host.state.onSessionReconnected = async () => { await host.restoreReviewAnnotationsCacheFromDisk(); if (reviewCtx()) { await loadReviewLineCommentsForScope(reviewCtx()).catch(() => undefined); } };
        host.restoreReviewAnnotationsCacheFromDisk();
        host.ensureWorkspaceMentionResolver();
        await host.restoreGlobalKeymap();
        await host.restoreTheme();
        await host.restoreStatusline(); await host.restoreTitle();
        await host.restoreRawMode();
        await host.restoreModelStore();
        await host.restoreSettings();
        // `openSession` re-reads the runtime's state (app.state) and would
        // overwrite the profile restored above with the still-default runtime
        // profile. Capture the persisted choice before that round-trip and
        // re-apply it afterwards.
        const persistedModelProfile = String(host.state.modelProfile || '').trim();
        host.state.setTranscriptFollowProvider(() => host.surfaceAccessor?.isViewportFollowing?.() ?? true);
        host.updateTerminalTitle();
        await host.resolveGitBranch();
        // Do not ask app.state for an implicit session: that RPC creates and
        // tracks a session (and can replay its transcript through the bridge).
        // Startup session contract: only --session may resume.
        const explicitSessionId = String(host.options.bootstrapTurn?.sessionId || '').trim();
        const missingResume = await applyMissingSessionNotice(host.sessionOpenHost(), explicitSessionId);
        const freshStartup = !explicitSessionId
            && (host.options.bootstrapTurn?.enabled === false || !!host.startupWorkspace);
        if (!freshStartup) {
            // Ask for the session we were told to resume, not for whatever the
            // host considers current: a gateway without a bootstrap session
            // would otherwise mint a fresh empty session on every mount.
            await host.bootstrapStateFromAppRpc(explicitSessionId || undefined);
        }
        await host.initializeInputHistory();
        // No explicit session means a fresh conversation. Resuming the state
        // default here replays the previous transcript on every console start.
        await host.openSession(explicitSessionId || (freshStartup ? undefined : host.state.sessionId) || undefined, { persistCurrentHistory: false, fresh: freshStartup, missing: missingResume }); if (freshStartup) { await host.bootstrapStateFromAppRpc(host.state.sessionId); }
        if (reviewCtx()) { void loadReviewLineCommentsForScope(reviewCtx()).catch(() => undefined); }
        const persistedProfileName = persistedModelProfile;
        const directProfile = persistedProfileName.includes('/');
        const profileExists = !!persistedProfileName && !!(host.options.model as any)?.profiles?.[persistedProfileName];
        if ((host.options.model as any)?.explicitModel) {
            host.state.setModelProfile('');
            host.updateTerminalTitle?.();
        } else if (directProfile && host.appRpc) {
            const profileApplied = applyPersistedModelProfile(host.options, persistedProfileName);
            if (!profileApplied) {
                host.state.setModelProfile('');
                host.updateTerminalTitle?.();
            } else {
                await host.activateModelProfile(persistedProfileName, undefined, true);
            }
        } else if (profileExists && host.appRpc) {
            await host.activateModelProfile(persistedProfileName, undefined, true);
        }
        if (host.state.securityLevel) {
            await applySecurityLevel(policyCommandHost(host), host.state.securityLevel, { notify: false, persist: false });
        }
        if (typeof host.modelCtx === 'function') { void loadModelContextWindow(host.modelCtx()).catch(() => undefined); }
        // Subscribe only after the initial session is selected. Subscribing
        // earlier lets the remote bridge seed the default session's timeline
        // into a new, non-resumed chat.
        host.bridge.bindState(host.sessionState);
        // Await remote seed/replay before declaring startup complete. Without
        // this, a fresh-session clear races async replay and old project
        // transcript can be appended after the clear.
        await Promise.resolve(host.bridge.subscribe());
        if (freshStartup) {
            // Local bridge subscription can synchronously project retained
            // host events, including a plan from a previous workspace session.
            // A plain workspace start owns a clean conversation unless the
            // caller explicitly supplied --session.
            host.state.setMessages([]);
            host.state.clearPlanTodos();
            host.state.setGoalSummary(null);
            host.state.clearActivities();
        }
        host.scheduleInputHistoryRestore();
        await host.refreshTools();
        await host.refreshMentionCatalog();
        await host.refreshScheduledTasks();
        await host.refreshUsageDigest();
        await host.refreshSummaryQualityDigest();
        await host.refreshCompactionDigest();
        await host.refreshTurnDiagnosticsDigest();

}

export function disposeConsole(host: AgentConsoleBootstrapHost): void {
        host.destroyed = true;
        void host.stopVoiceCapture(true).catch(() => undefined);
        void Promise.resolve(host.audioPlayback?.stop()).catch(() => undefined);
        host.clearStreamingMessageState();
        host.clearInputHistoryRestoreTimers();
        host.state.interruptAction = undefined;
        host.state.copyFocusedTextAction = undefined;
        host.state.forkMessageAction = undefined;
        host.state.undoMessageAction = undefined;
        host.state.activateSelectedSessionAction = undefined;
        host.state.openSelectedTaskAction = undefined;
        host.state.cancelSelectedTaskAction = undefined;
        host.state.retrySelectedTaskAction = undefined;
        host.state.retrySelectedPlanTodoAction = undefined;
        host.state.rollbackSelectedTaskAction = undefined;
        host.state.toggleSelectedScheduledTaskAction = undefined;
        host.state.cancelSelectedScheduledTaskAction = undefined;
        host.state.recoverSelectedScheduledTaskAction = undefined;
        host.state.runNowSelectedScheduledTaskAction = undefined;
        host.state.activateSelectedToolAction = undefined;
        host.state.resolveApprovalAction = undefined; host.state.approvalAlwaysAllowAction = undefined; host.state.modelUnavailableAction = undefined; host.state.scrollTranscriptAction = undefined; host.state.revealMessageAction = undefined; host.state.navigateUserMessageAction = undefined; host.state.sessionTabsAction = undefined; host.state.cycleReviewScopeAction = undefined; host.state.referenceItems = [];
        host.state.globalKeyInputAction = undefined;
        void host.persistInputHistory(); void host.persistSettings({ lastSessionId: host.state.sessionId, openSessionIds: host.state.openSessionIds, recentCommands: host.state.recentCommands });
        const shell = host.sshShell;
        host.sshShell = null;
        host.state.sshShell = null;
        if (shell) {
            void shell.close().catch(() => void 0);
        }
        host.dispose();

}
