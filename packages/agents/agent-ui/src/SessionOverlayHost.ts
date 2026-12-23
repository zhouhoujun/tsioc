import type { ToastEntry } from '@tsdi/components/ui/toast';
import type { CommandOutputStore } from './CommandOutputHistory';
import type { CommandOutputEntry } from './AgentSessionState';
import { SessionTranscriptHost } from './SessionTranscriptHost';
import type { AgentSessionState } from './AgentSessionState';
import {
    closeCommandOutputs as closeCommandOutputsInState,
    closeTextOverlay as closeTextOverlayInState,
    copySelectedCommandOutput as copySelectedCommandOutputInState,
    hasCommandOutputsFocus as hasCommandOutputsFocusInState,
    hasTextOverlayFocus as hasTextOverlayFocusInState,
    loadCommandOutputHistory as loadCommandOutputHistoryInState,
    moveCommandOutputSelection as moveCommandOutputSelectionInState,
    openCommandOutputs as openCommandOutputsInState,
    openTextOverlay as openTextOverlayInState,
    persistCommandOutput as persistCommandOutputInState,
    pushCommandOutput as pushCommandOutputInState,
    scrollCommandOutputsPage as scrollCommandOutputsPageInState,
    scrollCommandOutputsToEdge as scrollCommandOutputsToEdgeInState,
    scrollTextOverlay as scrollTextOverlayInState,
    scrollTextOverlayPage as scrollTextOverlayPageInState,
    scrollTextOverlayToEdge as scrollTextOverlayToEdgeInState,
    setCommandOutputStore as setCommandOutputStoreInState,
    setCommandOutputsFilter as setCommandOutputsFilterInState,
    setNotice as setNoticeInState,
    toggleCommandOutputs as toggleCommandOutputsInState
} from './OverlayState';

/** Notice, text overlay and command output projection facade. */
export abstract class SessionOverlayHost extends SessionTranscriptHost {
    protected abstract self(): AgentSessionState;

    setNotice(message: string): void { setNoticeInState(this.self(), message); }
    setToasts(entries: readonly ToastEntry[]): void { this.self().toasts = Array.isArray(entries) ? [...entries] : []; }
    openTextOverlay(title: string, lines: string[], visibleLines?: number, back?: () => void, pairing?: { qr?: string; links: string[] }): void { openTextOverlayInState(this.self(), title, lines, visibleLines, back, pairing); }
    closeTextOverlay(restoreParent = false): void { closeTextOverlayInState(this.self(), restoreParent); }

    /** Close the settings center and release its row/selection state. */
    closeSettingsCenter(): void {
        const state = this.self();
        state.settingsCenterOpen = false;
        state.settingsCenterQuery = '';
        state.settingsCenterRows = [];
        state.settingsCenterIndex = 0;
        state.settingsCenterPickAction = undefined;
        state.settingsCenterSectionPickAction = undefined;
        state.syncDerivedInputFocus();
    }
    hasTextOverlayFocus(): boolean { return hasTextOverlayFocusInState(this.self()); }
    pushCommandOutput(command: string, text: string, kind: CommandOutputEntry['kind'] = 'result'): string { return pushCommandOutputInState(this.self(), command, text, kind); }
    persistCommandOutput(entry: CommandOutputEntry): Promise<void> { return persistCommandOutputInState(this.self(), entry); }
    setCommandOutputStore(store: CommandOutputStore | undefined): void { setCommandOutputStoreInState(this.self(), store); }
    async loadCommandOutputHistory(): Promise<void> { return loadCommandOutputHistoryInState(this.self()); }
    openCommandOutputs(): void { openCommandOutputsInState(this.self()); }
    closeCommandOutputs(): void { closeCommandOutputsInState(this.self()); }
    toggleCommandOutputs(): void { toggleCommandOutputsInState(this.self()); }
    hasCommandOutputsFocus(): boolean { return hasCommandOutputsFocusInState(this.self()); }
    setCommandOutputsFilter(filter: string): void { setCommandOutputsFilterInState(this.self(), filter); }
    moveCommandOutputSelection(delta: number): void { moveCommandOutputSelectionInState(this.self(), delta); }
    copySelectedCommandOutput(): Promise<boolean> { return copySelectedCommandOutputInState(this.self()); }
    scrollCommandOutputsToEdge(position: 'start' | 'end'): void { scrollCommandOutputsToEdgeInState(this.self(), position); }
    scrollCommandOutputsPage(delta: number, pageSize?: number): void { scrollCommandOutputsPageInState(this.self(), delta, pageSize); }
    scrollTextOverlay(delta: number): void { scrollTextOverlayInState(this.self(), delta); }
    scrollTextOverlayPage(delta: number, pageSize?: number): void { scrollTextOverlayPageInState(this.self(), delta, pageSize); }
    scrollTextOverlayToEdge(position: 'start' | 'end'): void { scrollTextOverlayToEdgeInState(this.self(), position); }

    get visibleCommandOutputs(): CommandOutputEntry[] {
        const needle = this.commandOutputsFilter.trim().toLowerCase();
        if (!needle) {
            return this.commandOutputs;
        }
        return this.commandOutputs.filter(entry =>
            entry.command.toLowerCase().includes(needle) || entry.text.toLowerCase().includes(needle)
        );
    }

    get textOverlayPageSize(): number {
        return this.textOverlay?.visibleLines ?? this.consoleOptions.reviewDetailVisibleLines;
    }

    get textOverlayVisibleLines(): string[] {
        if (!this.textOverlay) {
            return [];
        }
        const visible = this.textOverlayPageSize;
        return this.textOverlay.lines.slice(this.textOverlay.scroll, this.textOverlay.scroll + visible);
    }
}
