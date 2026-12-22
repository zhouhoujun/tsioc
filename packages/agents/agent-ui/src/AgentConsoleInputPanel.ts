import { Attribute, Component, ReactiveEffect, reactive, EventEmitter } from '@tsdi/components';
import { DialogComponent } from '@tsdi/components/ui/dialog';
import { IconDirective } from '@tsdi/components/ui/icon';
import { formatCompactNumber } from '@tsdi/core';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel, formatAgentKeymapActionLabel, formatAgentPanelLabel as panelLabel, formatAgentPanelStatusLabel as panelStatusLabel } from './agent-ui.i18n';
import {
    attachComposerFile,
    composerAgentLabel,
    composerAgentPickerLabel,
    composerModelLabel,
    composerModelPickerLabel,
    composerSendDisabled,
    composerSendLabel,
    interruptComposerTurn,
    openComposerAgentMenu,
    openComposerModelMenu
} from './AgentConsoleComposerToolbar';
import { formatAgentConsoleInputBadges } from './AgentConsoleInputBadges';
import { formatScheduledTaskDetailLines } from './AgentConsoleScheduledTaskFormat';
import { AgentConsoleQueueChipsComponent } from './AgentConsoleQueueChips';
import { AgentConsoleGoalPillComponent } from './AgentConsoleGoalPill';
import { resolveAgentConsoleFocusKey } from './AgentConsoleFocusKeys';
import { routeAgentConsoleMenuKey } from './AgentConsoleMenuKeys';
import { formatSessionAge, formatSessionHint } from './AgentConsoleFormatters';
import { formatReviewHeaderMeta, formatReviewSelectionMeta, formatReviewStatsMeta } from './AgentConsoleReviewPanelFormat';
import { resolveMessageRowOffset } from './AgentConsoleTranscriptLayout';
import { AgentMessage, basenameAgentPath, ScheduledAgentTask } from '@tsdi/agent';
import {
    AgentConsoleActivity,
    AgentConsoleHealthItem,
    AgentConsoleHealthStatus,
    AgentConsolePlanTodoItem,
    AgentConsoleReviewWorker,
    AgentConsoleReviewTaskItem,
    AgentConsoleSessionItem,
    AgentConsoleSelectMenu,
    AgentConsoleSessionState,
    AgentConsoleTokenUsage,
    AgentConsoleToolItem,
    AgentConsoleToolRun,
    AgentConsoleCommandOutputEntry
} from './AgentConsoleSessionState';
import { isAgentConsoleSuggestionMenu } from './AgentConsoleSuggestions';
import { formatToolPanelInactiveSuffix, formatToolPanelLastRun, formatToolPanelStatus, formatToolPanelTitle } from './AgentConsoleToolPanelText';
import {
    AgentConsoleMarkdownLine,
    AgentConsoleMarkdownToken,
    AgentConsoleMarkdownTone,
    renderAgentConsoleMarkdownLines
} from './AgentConsoleMarkdown';
import {
    AgentConsoleRenderedLine,
    AgentConsoleRenderedMessageItem,
    renderAgentConsoleMessageItems,
    AgentConsoleMessageRendererRegistry,
    resolveAgentConsoleMarkdownToneStyle
} from './AgentConsoleMessageRenderers';
import { AgentConsoleMessageOutletDirective } from './AgentConsoleMessageOutlet';
import {
    AgentConsoleTheme,
    AgentConsoleThemeStyles,
    defaultAgentConsoleTheme,
    styleTextToObject
} from './AgentConsoleTheme';
import { DIALOG_CLOSE_STYLE, menuShellStyle, resolvePanelThemeStyles, resolveSectionFrameStyle } from './AgentConsolePanelStyles';
import { AgentConsoleStatuslineField } from './AgentConsoleStatusline';
import { DEFAULT_TIMELINE_LABELS, resolveTimelineWindowLedger, TimelineWindowMode } from './AgentConsoleTimelineWindow';
import {
    buildBrandBlock as buildTerminalBrandBlock,
    resolveEnterAction as resolveConsoleEnterAction,
    resolveListWindow as resolveConsoleListWindow,
    resolveSelectWindow as resolveConsoleSelectWindow,
} from '@tsdi/components/ui/input';
import {
    PanelComponent,
} from '@tsdi/components/ui/panel';
import {
    ListComponent,
} from '@tsdi/components/ui/list';
import { SelectComponent } from '@tsdi/components/ui/select';
import { TextareaComponent } from '@tsdi/components/ui/textarea';
import { MessageRowComponent } from '@tsdi/components/ui/message-row';
import { applyAgentConsoleComposerInput } from './AgentConsolePastedText';
export * from './AgentConsoleMessagePanels';
export * from './AgentConsoleOverlayPanels';
export * from './AgentConsoleTaskPanels';
export * from './AgentConsoleResourcePanels';
@Component({
    selector: 'agent-console-input-panel',
    imports: [TextareaComponent, AgentConsoleQueueChipsComponent, AgentConsoleGoalPillComponent, IconDirective],
    template: `
    <div class="console-panel console-input-panel">
        <agent-console-goal-pill :state="state"></agent-console-goal-pill>
        <div class="input-shell" renderRegion="input" blockGap="none">
            <div class="input-attachments" v-show="attachEnabled || interruptEnabled || pendingAttachments.length">
                <button type="button" class="input-attach" v-show="attachEnabled" aria-label="{{attachLabel}}" @click="attach">{{attachLabel}}</button>
                <button type="button" class="input-stop" v-show="interruptEnabled" aria-label="{{interruptLabel}}" @click="interrupt">{{interruptLabel}}</button>
                <button type="button" class="input-attachment" v-for="(attachment, index) in pendingAttachments" aria-label="{{removeAttachmentLabelFor(attachment.name)}}" @click="removePendingAttachment(index)">
                    <img v-if="attachmentPreview(attachment)" class="input-attachment-thumb" :src="attachmentPreview(attachment)" :alt="attachment.name" loading="lazy" />
                    <span class="input-attachment-name">{{attachment.name}}</span>
                    <span class="input-attachment-remove"><icon name="close" size="xs" aria-hidden="true"></icon></span>
                </button>
            </div>
            <agent-console-queue-chips></agent-console-queue-chips>
            <div class="input-entry">
                <ui-textarea composer :value="input" :prompt="inputPromptBase" :placeholder="inputPlaceholderLabel" :cursorPos="inputCursor" :focused="inputFocused" :continuationPrompt="'  '" :mask="inputSecret" @inputAction="onInput" @cursorAction="onCursorChange" @keydownAction="onKeydown"></ui-textarea>
            </div>
            <div class="wizard-banner" v-show="wizardOpen">
                <label class="wizard-title">{{wizardTitleLabel}}</label>
                <label class="wizard-step">{{wizardStepLabel}}</label>
                <label class="wizard-help" v-show="wizardHelpLabel">{{wizardHelpLabel}}</label>
                <label class="wizard-summary" v-show="wizardSummaryLabel">{{wizardSummaryLabel}}</label>
                <label class="wizard-hint" v-show="wizardHintLabel">{{wizardHintLabel}}</label>
            </div>
            <div class="input-toolbar">
                <button type="button" class="input-tool input-tool-attach" v-show="attachEnabled" aria-label="{{attachLabel}}" title="{{attachLabel}}" @click="attach"><icon name="plus" size="md" aria-hidden="true"></icon></button>
                <button type="button" class="input-tool input-tool-agent" v-show="agentMenuEnabled" aria-label="{{agentPickerLabel}}" title="{{agentPickerLabel}}" @click="openAgentMenu">
                    <span class="input-tool-label">{{agentMenuLabel}}</span>
                    <span class="input-tool-caret" aria-hidden="true"><icon name="chevron-down" size="xs"></icon></span>
                </button>
                <button type="button" class="input-tool input-tool-model" v-show="modelMenuEnabled" aria-label="{{modelPickerLabel}}" title="{{modelPickerLabel}}" @click="openModelMenu">
                    <span class="input-tool-label">{{modelMenuLabel}}</span>
                    <span class="input-tool-caret" aria-hidden="true"><icon name="chevron-down" size="xs"></icon></span>
                </button>
                <span class="input-tool-spacer"></span>
                <button type="button" class="input-tool input-tool-send" :disabled="sendDisabled" aria-label="{{sendButtonLabel}}" title="{{sendButtonLabel}}" @click="submitOrInterrupt"><icon [name]="interruptEnabled ? 'stop' : 'arrow-up'" size="md" aria-hidden="true"></icon></button>
            </div>
        </div>
        <label class="input-meta" v-show="modeBadgeLabel || metaPrefixLabel || attentionBadgeLabel">
            <span class="input-meta-item" v-show="modeBadgeLabel">{{modeBadgeLabel}}</span>
            <span class="input-meta-sep" v-show="modeBadgeLabel && (metaPrefixLabel || attentionBadgeLabel)"> · </span>
            <span class="input-meta-item" v-show="metaPrefixLabel">{{metaPrefixLabel}}</span>
            <span class="input-meta-sep" v-show="metaPrefixLabel && attentionBadgeLabel"> · </span>
            <span class="input-meta-item input-attention" v-show="attentionBadgeLabel">{{attentionBadgeLabel}}</span>
        </label>
    </div>
    `
})
export class AgentConsoleInputPanelComponent {
    constructor(private state?: AgentConsoleSessionState, @Optional() private translator?: TranslatorService) {}

    @Attribute() theme: AgentConsoleTheme = defaultAgentConsoleTheme;
    @Attribute() submitAction = new EventEmitter<void>();

    protected get activeTheme(): AgentConsoleTheme {
        return this.state?.theme || this.theme || defaultAgentConsoleTheme;
    }

    protected get activeThemeStyles(): AgentConsoleThemeStyles {
        return resolvePanelThemeStyles(this.state, this.theme);
    }

    get input(): string {
        return this.state?.input || '';
    }

    get inputSecret(): boolean {
        return !!this.state?.inputSecret;
    }

    get pendingAttachments() {
        return this.state?.pendingAttachments || [];
    }

    get removeAttachmentLabel(): string {
        return this.translator?.translate('agent.message.removeAttachment') || 'Remove attachment';
    }

    removeAttachmentLabelFor(name: string): string {
        const label = this.removeAttachmentLabel;
        return name ? `${label}: ${name}` : label;
    }

    get attachEnabled(): boolean {
        return !!this.state?.attachAction;
    }

    get attachLabel(): string {
        return this.translator?.translate('agent.message.attachFile') || 'Attach';
    }

    get interruptEnabled(): boolean {
        const status = this.state?.status;
        return !!this.state?.interruptAction && (status === 'running' || status === 'reasoning');
    }

    get interruptLabel(): string {
        return this.translator?.translate('agent.message.stopTurn') || 'Stop';
    }

    get agentMenuEnabled(): boolean { return !!this.state?.openAgentMenuAction; }
    get modelMenuEnabled(): boolean { return !!this.state?.openModelMenuAction; }
    get agentPickerLabel(): string { return composerAgentPickerLabel(this.translator); }
    get modelPickerLabel(): string { return composerModelPickerLabel(this.translator); }
    get agentMenuLabel(): string { return composerAgentLabel(this.state); }
    get modelMenuLabel(): string { return composerModelLabel(this.state); }
    get sendDisabled(): boolean { return composerSendDisabled(this.state, this.interruptEnabled); }
    get sendButtonLabel(): string { return composerSendLabel(this.translator, this.interruptEnabled, this.interruptLabel); }

    openAgentMenu(): void { openComposerAgentMenu(this.state); }
    openModelMenu(): void { openComposerModelMenu(this.state); }

    async submitOrInterrupt(): Promise<void> {
        if (this.interruptEnabled) {
            this.interrupt();
            return;
        }
        await this.submit();
    }

    attach(): void { attachComposerFile(this.state); }
    interrupt(): void { interruptComposerTurn(this.state); }

    attachmentPreview(attachment: { kind?: string; imageUrl?: string; dataUrl?: string }): string { return attachment?.kind === 'image' ? String(attachment.imageUrl || attachment.dataUrl || '') : ''; }

    removePendingAttachment(index: number): void {
        const attachments = this.pendingAttachments;
        this.state?.setPendingAttachments(attachments.filter((_, itemIndex) => itemIndex !== index));
    }

    set input(value: string) {
        this.state?.setInput(value, value.length);
    }

    get titleStyle() {
        return this.activeThemeStyles.inputTitle;
    }

    get inputCursor(): number {
        return this.state?.inputCursor ?? this.input.length;
    }

    get inputFocused(): boolean {
        // Modal overlays (menus, dialogs, questions, approvals, wizard prompts)
        // cover the composer, but the textarea must keep DOM focus so keys
        // still reach the console. A blurred textarea drops them on <body>:
        // menus cannot be navigated and Escape cannot close a dialog. Plain
        // transcript focus must not keep the composer focused (arrows belong
        // to message navigation, not history).
        const state = this.state;
        const modalFocus = !!(state?.selectMenu || state?.textOverlay
            || state?.pendingQuestion || state?.approvalsFocused || state?.modalPromptActive);
        return state?.inputFocused !== false || modalFocus;
    }

    get shellStyle() {
        return this.activeThemeStyles.inputShell;
    }

    get captionStyle() {
        return this.activeThemeStyles.inputCaption;
    }

    get inputPromptBase(): string { return this.state?.inputPrompt || this.state?.consoleOptions?.inputPrompt || ''; }
    get modeBadgeLabel(): string { return formatAgentConsoleInputBadges(this.state, this.translator).join(' · '); }
    get inputBadgeLabel(): string { const badges = this.modeBadgeLabel; return badges ? ` · ${badges}` : ''; }

    /** Current-session attention count (approvals + questions + queue). */
    get attentionBadgeLabel(): string {
        const state = this.state;
        const count = (state?.pendingApprovals?.length || 0)
            + (state?.pendingQuestionQueue?.length || 0)
            + (Number(state?.queuedPromptCount) || 0);
        return count > 0 ? panelLabel(this.translator, 'input', 'attentionBadge', '! {count}', { count }) : '';
    }

    /** Active agent profile in the meta rail (never inside the prompt). */
    get agentBadgeLabel(): string {
        const name = String(this.state?.activeArchetype || '').trim();
        return name ? panelLabel(this.translator, 'input', 'agentBadge', 'agent {name}', { name }) : '';
    }
    get inputPrompt(): string { return `${this.inputPromptBase}${this.inputBadgeLabel}`; }

    get inputPlaceholderLabel(): string {
        return this.state?.inputPlaceholderLabel || '';
    }

    get wizardOpen(): boolean {
        return !!this.state?.providerWizard?.open;
    }

    get wizardTitleLabel(): string {
        const wizard = this.state?.providerWizard;
        const title = formatAgentUiLabel(this.translator, 'agent.menu.provider.title', 'Add provider');
        return wizard?.open ? `${title} · ${wizard.progress || ''}`.trim() : '';
    }

    get wizardStepLabel(): string {
        return this.state?.providerWizard?.stepLabel || '';
    }

    get wizardHelpLabel(): string {
        return this.state?.providerWizard?.help || '';
    }

    get wizardSummaryLabel(): string {
        return this.state?.providerWizard?.summary.join(' · ') || '';
    }

    get wizardHintLabel(): string {
        return this.state?.providerWizard?.hint || '';
    }

    get wizardTitleStyle() {
        return this.activeThemeStyles.inputTitle;
    }

    get wizardStepStyle() {
        return this.activeThemeStyles.inputCaption;
    }

    get wizardHelpStyle() {
        return this.activeThemeStyles.inputHint || this.activeThemeStyles.inputCaption;
    }

    get wizardHintStyle() {
        return this.activeThemeStyles.inputCaption;
    }

    get entryStyle() {
        return this.activeThemeStyles.inputField;
    }

    get entryShellStyle() {
        return this.activeThemeStyles.inputEntry;
    }

    get promptStyle() {
        return this.activeThemeStyles.inputPrompt;
    }

    get fieldStyle() {
        return this.inputSecret
            ? { ...this.activeThemeStyles.inputField, '-webkit-text-security': 'disc' }
            : this.activeThemeStyles.inputField;
    }

    get hintStyle() {
        return this.activeThemeStyles.inputHint;
    }

    get hintLabel(): string {
        return this.state?.inputHintLabel || '';
    }

    get metaPrefixLabel(): string {
        const planNudge = this.state?.planNudgeActive ? panelLabel(this.translator, 'input', 'planNudge', 'Planning intent detected · use /plan') : '';
        return [this.state?.providerWizardLabel, planNudge, this.hintLabel].filter(Boolean).join(' · ');
    }

    get metaLabel(): string {
        return this.metaPrefixLabel;
    }

    async submit(): Promise<void> {
        if (this.submitAction.observed) {
            this.submitAction.emit();
        } else {
            await this.state?.submitAction?.();
        }
    }

    protected syncTextareaState(target?: HTMLTextAreaElement | null): void {
        if (!target || !this.state) {
            return;
        }
        const value = this.state.input || '';
        const cursor = this.state.inputCursor ?? value.length;
        if (target.value !== value) {
            target.value = value;
        }
        if (typeof target.setSelectionRange === 'function') {
            target.setSelectionRange(cursor, cursor);
        }
        target.focus?.();
    }

    onInput(event: Event): void {
        const target = event?.target as HTMLTextAreaElement | null;
        applyAgentConsoleComposerInput(this.state, target, () => this.syncTextareaState(target));
    }

    onCursorChange(event: Event): void {
        const target = event?.target as HTMLTextAreaElement | null;
        if (typeof target?.selectionStart === 'number') {
            this.state?.setInputCursor(target.selectionStart);
        }
    }

    protected isEnterKey(event: KeyboardEvent): boolean {
        const key = String(event?.key || '').trim().toLowerCase();
        const code = String(event?.code || '').trim().toLowerCase();
        return key === 'enter'
            || key === 'return'
            || code === 'enter'
            || code.endsWith('enter');
    }

    protected isEscapeKey(event: KeyboardEvent): boolean {
        const key = String(event?.key || '').trim().toLowerCase();
        const code = String(event?.code || '').trim().toLowerCase();
        return key === 'escape' || key === 'esc' || code === 'escape';
    }

    /** Map a browser key event onto the focus-layer key vocabulary (`up`, `enter`, …). */
    protected resolveFocusKey(event: KeyboardEvent): string {
        return resolveAgentConsoleFocusKey(this.state?.focusLayers, event);
    }

    async onKeydown(event: KeyboardEvent): Promise<void> {
        const key = String(event?.key || event?.code || '');
        // Modal dialogs own the keyboard while open: navigation, apply, search
        // typing and Esc must never reach the draft or input history.
        if (this.state?.projectSettingsOpen || this.state?.settingsCenterOpen) {
            const handled = await this.state?.globalKeyInputAction?.(event.key, {
                ctrlKey: event.ctrlKey,
                metaKey: event.metaKey,
                shiftKey: event.shiftKey,
                altKey: event.altKey
            });
            if (handled !== false) {
                event.preventDefault?.();
            }
            return;
        }
        // A text overlay owns its keys: Escape closes it, arrows/pages scroll
        // it and printable keys never leak into the draft behind it.
        if (this.state?.textOverlay) {
            if (this.isEscapeKey(event)) {
                event.preventDefault?.();
                // Esc restores the parent dialog (e.g. /help group list after
                // the route catalogue), matching the TUI focus layer.
                this.state.closeTextOverlay(true);
                return;
            }
            const normalized = key.toLowerCase().replace(/^arrow/, '');
            if (await this.state.focusLayers.handleTextOverlayKey(normalized, { setFocused() { /* no-op */ } } as any)) {
                event.preventDefault?.();
                return;
            }
            if (!event.ctrlKey && !event.metaKey && !event.altKey && key.length === 1) {
                event.preventDefault?.();
                return;
            }
        }
        // A pending question owns Enter and (with an empty draft) the number
        // keys in the browser too: Enter answers the custom draft or the
        // highlighted option, digits pick a numbered option. Without this the
        // default textarea handling started a chat turn instead of answering.
        if (this.state?.pendingQuestion) {
            if (this.isEnterKey(event) && !event.shiftKey) {
                event.preventDefault?.();
                if (this.state.input.trim()) {
                    await this.state.submitPendingQuestionInput();
                } else {
                    await this.state.choosePendingQuestion(this.state.pendingQuestionSelectedIndex);
                }
                return;
            }
            if (!event.ctrlKey && !event.metaKey && !event.altKey
                && !this.state.input && /^[1-9]$/.test(key)) {
                event.preventDefault?.();
                await this.state.choosePendingQuestion(Number(key) - 1);
                return;
            }
        }
        // Approvals keep their TUI decision keys in the browser: a/d/A must act
        // immediately while the turn is blocked (Esc rejects).
        if (this.state?.approvalsFocused && this.state.pendingApprovals?.length) {
            const focusKey = this.state.focusLayers.resolveShortcutKey(event.key);
            if (focusKey && await this.state.handleFocusKey(focusKey, { setFocused() { /* no-op */ } } as any)) {
                event.preventDefault?.();
                return;
            }
            // The approval prompt owns printable keys: typing must not reach
            // the composer behind the dialog (where `a`/`d` would also decide).
            if (!event.ctrlKey && !event.metaKey && !event.altKey && key.length === 1) {
                event.preventDefault?.();
                return;
            }
        }
        if ((key === 'ArrowUp' || key === 'ArrowDown') && !this.state?.selectMenu) {
            const handled = this.state?.inputHistoryController.navigate(key === 'ArrowUp' ? -1 : 1);
            if (handled) {
                this.syncTextareaState(event.target as HTMLTextAreaElement | null);
                event.preventDefault?.();
                return;
            }
        }
        if (await this.state?.globalKeyInputAction?.(event.key, { ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey })) {
            event.preventDefault?.();
            return;
        }
        if (event.key === 'Tab'
            && !event.ctrlKey && !event.metaKey && !event.altKey
            && (this.state?.status === 'running' || this.state?.status === 'reasoning')
            && this.state?.input.trim()
            && isAgentConsoleSuggestionMenu(this.state?.selectMenu)) {
            const queued = await this.state?.queueDraftAction?.();
            if (queued) {
                event.preventDefault?.();
                return;
            }
        }
        if (await routeAgentConsoleMenuKey(this.state, event, this.isEnterKey(event))) {
            return;
        }
        // Overlay dialogs (text overlay, pending question, approvals, settings
        // popup) own Escape in the browser too; the focus stack dismisses the
        // top layer.
        if (this.isEscapeKey(event) && this.state?.focusLayers?.isAnyFocusActive?.()) {
            event.preventDefault?.();
            await this.state.focusLayers.handleEscape({ setFocused() { /* no-op */ } } as any);
            return;
        }
        // A modal dialog is not a text field: printable keys must not leak into
        // the draft behind it (pending questions keep the composer editable for
        // custom answers, handled above).
        if ((this.state?.textOverlay || this.state?.approvalsFocused || this.state?.settingsPageOpen)
            && !event.ctrlKey && !event.metaKey && !event.altKey
            && key.length === 1) {
            event.preventDefault?.();
            return;
        }
        // Focus-owned panels (sessions/tasks/jobs/tools/review/message detail/
        // outputs) reuse their shared keys in the browser too: the composer keeps
        // DOM focus, so without this routing the advertised "up/down move, enter
        // select" hints were dead in the web console.
        if (this.state?.focusLayers?.isAnyFocusActive?.()) {
            const focusKey = this.resolveFocusKey(event);
            if (focusKey && await this.state.handleFocusKey(focusKey, { setFocused() { /* no-op */ } } as any)) {
                event.preventDefault?.();
                return;
            }
            // A blocking focus layer owns the keyboard: printable keys must not
            // leak into the draft behind it. Read-only notice overlays keep the
            // composer usable, matching the TUI overlay-only rule.
            if (!event.ctrlKey && !event.metaKey && !event.altKey && key.length === 1 && !this.state?.textOverlay) {
                event.preventDefault?.();
                return;
            }
        }
        if (this.state?.vimMode) {
            if (this.state.inputMode === 'insert' && this.isEscapeKey(event)) {
                event.preventDefault?.();
                this.state.setInputMode('normal');
                return;
            }
            if (this.state.inputMode === 'normal') {
                if (!event.ctrlKey && !event.metaKey && !event.altKey) {
                    event.preventDefault?.();
                    this.state.handleVimKey(event.key);
                    this.syncTextareaState(event.target as HTMLTextAreaElement | null);
                    return;
                }
            }
        }
        if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
            const queued = await this.state?.queueDraftAction?.();
            if (queued) {
                event.preventDefault?.();
                return;
            }
            return;
        }
        if (this.isEnterKey(event)) {
            const enterAction = resolveConsoleEnterAction({
                ctrlKey: event.ctrlKey,
                altKey: event.altKey,
                hasSelectMenu: !!this.state?.selectMenu
            });
            if (enterAction === 'confirm-selection') {
                event.preventDefault?.();
                await this.state?.confirmSelectMenu();
                return;
            }
            if (enterAction !== 'submit') {
                return;
            }
            event.preventDefault?.();
            await this.submit();
            return;
        }
    }
}

