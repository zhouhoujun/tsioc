import type { AgentMessage } from '@tsdi/agent';
import { CLEAR_SCROLLBACK_SEQUENCE, type ConsoleTextChunk } from './console-ports';
import type { TerminalInputSequenceResult } from './console-ports';
import type { HealthItem } from './AgentSessionState';
import type { GlobalAction, Keymap } from './Keymap';
import { CONSOLE_DEFAULT_KEYMAP } from './Keymap';
import { PolicyHost } from './PolicyHost';
import {
    EditModeHandlerContext,
    dismissEditMode,
    enterEditMode,
    handleIdleEscape,
    startEditTarget
} from './EditModeHandlers';
import { decodeGlobalKey } from './StreamHelpers';
import { handleSettingsCenterBrowserKey } from './SettingsCenterKeys';
import { handleProjectSettingsBrowserKey } from './ProjectSettingsKeys';
import {
    executeGlobalKeyActionView,
    handleBrowserGlobalKeyInputView,
    handleGlobalKeyInputView
} from './GlobalKeyInputController';
import {
    closingSessionMessageView,
    handleTerminalInputView,
    openCommandPaletteView,
    requestTerminalExitView
} from './TerminalInputController';
import { collectHealthItems } from './HealthView';
import { navigateThreadCycle } from './ProjectProjection';
import { globalKeyInputHost, terminalInputHost } from './HostFactories';
import { editCtx } from './HandlerContexts';
import { readSettingsKeybindings as readSettingsKeybindingsView, type SettingsKeybinding } from './SettingsKeybinds';

/** Terminal input, global keymap, editing, overlay and navigation projections. */
export abstract class KeyInputHost extends PolicyHost {
    protected abstract globalKeymap?: Keymap | null;
    protected abstract openSession(sessionId?: string): Promise<void>;

    /**
     * Settings surface: effective keybindings for the web page list (the
     * terminal keeps `/keymap list`). Read-only projection of the same keymap.
     */
    async readSettingsKeybindings(): Promise<SettingsKeybinding[]> {
        return readSettingsKeybindingsView(this.globalKeymap, this.state.effectiveVimBindings, this.translator);
    }

    protected editCtx(): EditModeHandlerContext { return editCtx(this); }

    protected decodeGlobalKey(raw: string): string {
        return decodeGlobalKey(raw);
    }

    protected async handleGlobalKeyInput(raw: string): Promise<boolean> {
        return handleGlobalKeyInputView(globalKeyInputHost(this), raw);
    }

    protected async handleBrowserGlobalKeyInput(key: string, modifiers: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean }): Promise<boolean> {
        const projectHandled = await handleProjectSettingsBrowserKey(this as any, key, modifiers);
        if (projectHandled) {
            return true;
        }
        const settingsHandled = await (this as any).handleSettingsCenterBrowserKey?.(key, modifiers);
        if (settingsHandled) {
            return true;
        }
        return handleBrowserGlobalKeyInputView(globalKeyInputHost(this), key, modifiers);
    }

    /**
     * P130 edit-last-message Esc state machine (G55/G70):
     * edit-active Esc dismisses (records target for step-back); idle double
     * Esc within the configured editEscapeWindowMs re-enters at the previous message, or
     * at the last editable user message when no dismissal is recent.
     */
    protected async handleIdleEscape(): Promise<boolean> {
        return handleIdleEscape(this.editCtx());
    }

    protected async enterEditMode(): Promise<boolean> {
        return enterEditMode(this.editCtx());
    }

    protected startEditTarget(target: AgentMessage): void {
        startEditTarget(this.editCtx(), target);
    }

    protected dismissEditMode(): boolean {
        return dismissEditMode(this.editCtx());
    }

    protected async executeGlobalKeyAction(action: GlobalAction): Promise<boolean> {
        return executeGlobalKeyActionView(globalKeyInputHost(this), action);
    }

    protected clearScrollback(): boolean {
        if (this.surfaceAccessor) {
            this.surfaceAccessor.writeRawTerminalData?.(CLEAR_SCROLLBACK_SEQUENCE);
            this.surfaceAccessor.resetTerminalRenderState?.();
        }
        return true;
    }

    protected toggleWhichKeyOverlay(): void {
        const visible = !this.state.whichKeyVisible;
        if (visible) {
            this.state.whichKeyPage = 0;
            this.refreshWhichKeyBindings();
        }
        this.state.setWhichKeyVisible(visible);
    }

    protected refreshWhichKeyBindings(): void {
        const context = this.resolveKeymapContext();
        const allBindings = Object.entries(this.globalKeymap!.effectiveBindings(context));
        const filtered = this.state.whichKeyFilterCustom
            ? allBindings.filter(([key]) => !(key in CONSOLE_DEFAULT_KEYMAP) || CONSOLE_DEFAULT_KEYMAP[key] === undefined)
            : allBindings;
        const pageSize = 25;
        const start = this.state.whichKeyPage * pageSize;
        const paged = filtered.slice(start, start + pageSize);
        this.state.setWhichKeyBindings(paged.map(([key, action]) => ({ key, action })));
    }

    protected async toggleHealthPopover(): Promise<void> {
        const visible = !this.state.healthPopoverVisible;
        if (visible) {
            this.state.setHealthItems(await this.collectHealthItems());
        }
        this.state.setHealthPopoverVisible(visible);
    }

    protected async collectHealthItems(): Promise<HealthItem[]> {
        return collectHealthItems(this.appRpc, () => this.rpcRequestContext(), this.state, this.translator) as any;
    }

    protected canThreadNavigate(): boolean {
        return !!this.appRpc
            && this.state.focusLayers.hasMessageFocus()
            && !this.state.messageDetailOpen
            && !this.state.selectMenu;
    }

    protected canMessageNavigate(): boolean {
        return this.state.focusLayers.hasMessageFocus()
            && !this.state.messageDetailOpen
            && !this.state.selectMenu;
    }

    protected async navigateThreadChildFirst(): Promise<boolean> {
        const sessionId = this.state.sessionId;
        if (!sessionId || !this.sessionService) {
            return false;
        }
        const children = await this.sessionService.getDelegationChildren(sessionId, {}, this.state);
        const first = children?.[0];
        if (!first?.childSessionId) {
            return false;
        }
        await this.openSession(String(first.childSessionId));
        return true;
    }

    protected async navigateThreadCycle(delta: 1 | -1): Promise<boolean> {
        return navigateThreadCycle(delta, this.sessionService, this.state, (sessionId: string) => this.openSession(sessionId));
    }

    protected async navigateThreadParent(): Promise<boolean> {
        const sessionId = this.state.sessionId;
        if (!sessionId || !this.sessionService) {
            return false;
        }
        const lineage = await this.sessionService.getDelegationLineage(sessionId, { limit: 1 }, this.state);
        const parentEdge = lineage?.[0];
        if (!parentEdge?.parentSessionId) {
            return false;
        }
        await this.openSession(String(parentEdge.parentSessionId));
        return true;
    }

    protected openCommandPalette(query = ''): void {
        openCommandPaletteView(terminalInputHost(this), query);
    }

    async handleTerminalInput(
        decoded: TerminalInputSequenceResult,
        chunk: ConsoleTextChunk
    ): Promise<void> {
        await handleTerminalInputView(terminalInputHost(this), decoded, chunk);
    }

    protected async requestTerminalExit(message?: string): Promise<void> {
        await requestTerminalExitView(terminalInputHost(this), message ?? this.closingSessionMessage());
    }

    protected closingSessionMessage(): string {
        return closingSessionMessageView(terminalInputHost(this));
    }
}
