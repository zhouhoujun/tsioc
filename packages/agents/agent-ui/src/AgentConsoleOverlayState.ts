import { dismissBackgroundPanels } from './AgentConsoleDialogExclusivity';
import type { AgentConsoleCommandOutputEntry, AgentConsoleSessionState } from './AgentConsoleSessionState';
import { AGENT_CONSOLE_COMMAND_OUTPUT_RING_CAP } from './AgentConsoleSessionState';
import type { CommandOutputStore } from './AgentConsoleCommandOutputHistory';
import type { AgentConsoleCommandOutputHistoryEntry } from './AgentConsoleCommandOutputHistory';
import type { AgentConsoleTextOverlayState } from './AgentConsoleStateTypes';
import { redactCommandOutputSecret } from './AgentConsoleCommandOutputHistory';
import { layoutAgentConsolePairOverlay, pairingOverlayBodyRows } from './AgentConsolePairOverlay';

export function setNotice(state: AgentConsoleSessionState, message: string): void {
        state.notice = message;
    }

export function openTextOverlay(state: AgentConsoleSessionState, title: string, lines: string[], visibleLines?: number, back?: () => void, pairing?: { qr?: string; links: string[] }): void {
        dismissBackgroundPanels(state, 'textOverlay');
        const content = (Array.isArray(lines) ? lines : []).map(line => String(line ?? ''));
        if (!content.length) {
            return;
        }
        // Pairing dialogs share the full area above the header so both the QR
        // and the link stay visible; other overlays keep the conservative cap
        // above the composer and scroll instead.
        const pairingCap = pairing ? pairingOverlayBodyRows(state.terminalRows) : 0;
        const cap = pairingCap > 0
            ? pairingCap
            : Math.max(0, Math.floor(Number(state.maxOverlayVisibleLines) || 0));
        const requested = typeof visibleLines === 'number' && visibleLines > 0 ? Math.floor(visibleLines) : undefined;
        const pageLimit = cap > 0 ? Math.min(cap, content.length) : content.length;
        const page = typeof requested === 'number'
            ? Math.min(requested, pageLimit)
            : (cap > 0 ? pageLimit : undefined);
        state.textOverlay = { title: String(title || ''), lines: content, scroll: 0, ...(page ? { visibleLines: page } : {}), ...(pairing ? { pairing } : {}) };
        state.textOverlayBack = back;
        state.syncDerivedInputFocus();
    }

/**
 * Re-layout a responsive pairing overlay when the terminal size changes.
 * The QR is dropped/reordered from the measured columns/rows so the link can
 * never disappear below the fold after a resize.
 */
export function reflowTextOverlay(state: { textOverlay?: AgentConsoleTextOverlayState | null; tabStripColumns?: number; maxOverlayVisibleLines?: number; terminalRows?: number; syncDerivedInputFocus?: () => void }): void {
        const overlay = state.textOverlay;
        const pairing = overlay?.pairing;
        if (!overlay || !pairing) {
            return;
        }
        const pairingCap = pairingOverlayBodyRows(state.terminalRows);
        const pageBudget = pairingCap > 0
            ? pairingCap
            : Math.max(0, Math.floor(Number(state.maxOverlayVisibleLines) || 0));
        const layout = layoutAgentConsolePairOverlay({
            qr: pairing.qr,
            links: pairing.links,
            columns: state.tabStripColumns,
            visibleLines: pageBudget
        });
        const cap = pageBudget;
        const page = cap > 0 ? Math.min(cap, layout.lines.length) : layout.lines.length;
        const scroll = Math.max(0, Math.min(Math.max(0, layout.lines.length - page), Number(overlay.scroll) || 0));
        const sameLines = overlay.lines.length === layout.lines.length
            && overlay.lines.every((line, index) => line === layout.lines[index]);
        if (sameLines && overlay.visibleLines === page && overlay.scroll === scroll) {
            return;
        }
        state.textOverlay = { ...overlay, lines: layout.lines, visibleLines: page > 0 ? page : undefined, scroll };
        state.syncDerivedInputFocus?.();
    }

export function closeTextOverlay(state: AgentConsoleSessionState, restoreParent = false): void {
        if (!state.textOverlay) {
            return;
        }
        const back = state.textOverlayBack;
        state.textOverlay = null;
        state.textOverlayBack = undefined;
        state.syncDerivedInputFocus();
        if (restoreParent) {
            back?.();
        }
    }

export function hasTextOverlayFocus(state: AgentConsoleSessionState): boolean {
        return !!state.textOverlay;
    }

export function pushCommandOutput(state: AgentConsoleSessionState, command: string, text: string, kind: AgentConsoleCommandOutputEntry['kind'] = 'result'): string {
        const body = String(text ?? '').trim();
        if (!body || !String(command ?? '').trim()) {
            return '';
        }
        const entry: AgentConsoleCommandOutputEntry = {
            id: `output-${++state.commandOutputSequence}`,
            command: String(command).trim(),
            text: body,
            ts: Date.now(),
            kind
        };
        state.commandOutputs = [entry, ...state.commandOutputs].slice(0, AGENT_CONSOLE_COMMAND_OUTPUT_RING_CAP);
        if (state.commandOutputsSelectedIndex >= state.visibleCommandOutputs.length) {
            state.commandOutputsSelectedIndex = Math.max(0, state.visibleCommandOutputs.length - 1);
        }
        state.persistCommandOutput(entry);
        return entry.id;
    }

export function persistCommandOutput(state: AgentConsoleSessionState, entry: AgentConsoleCommandOutputEntry): Promise<void> {
        const store = state.commandOutputStore;
        if (!store) {
            return Promise.resolve();
        }
        const execution = state.latestCommandExecution;
        const historyEntry: AgentConsoleCommandOutputHistoryEntry = {
            ...entry,
            text: redactCommandOutputSecret(entry.text),
            argsSummary: execution && execution.command === entry.command ? execution.args : undefined,
            requestId: execution && execution.status === 'running' ? execution.requestId : undefined,
            status: entry.kind === 'error' ? 'failed' : undefined,
            sessionId: state.sessionId || undefined,
            source: 'local'
        };
        return store.append(historyEntry) as Promise<void>;
    }

export function setCommandOutputStore(state: AgentConsoleSessionState, store: CommandOutputStore | undefined): void {
        state.commandOutputStore = store;
    }

export async function loadCommandOutputHistory(state: AgentConsoleSessionState): Promise<void> {
        const store = state.commandOutputStore;
        if (!store) {
            return;
        }
        const page = await store.list({ sessionId: state.sessionId, limit: AGENT_CONSOLE_COMMAND_OUTPUT_RING_CAP });
        if (page.items.length) {
            state.commandOutputs = page.items.slice(0, AGENT_CONSOLE_COMMAND_OUTPUT_RING_CAP) as unknown as AgentConsoleCommandOutputEntry[];
        }
    }

export function openCommandOutputs(state: AgentConsoleSessionState): void {
        dismissBackgroundPanels(state, 'commandOutputs');
        state.commandOutputsOpen = true;
        state.commandOutputsFilter = '';
        state.commandOutputsFilterMode = false;
        state.commandOutputsSelectedIndex = 0;
        state.syncDerivedInputFocus();
    }

export function closeCommandOutputs(state: AgentConsoleSessionState): void {
        if (!state.commandOutputsOpen) {
            return;
        }
        state.commandOutputsOpen = false;
        state.commandOutputsFilter = '';
        state.commandOutputsFilterMode = false;
        state.commandOutputsSelectedIndex = 0;
        state.syncDerivedInputFocus();
    }

export function toggleCommandOutputs(state: AgentConsoleSessionState): void {
        if (state.commandOutputsOpen) {
            state.closeCommandOutputs();
        } else {
            state.openCommandOutputs();
        }
    }

export function hasCommandOutputsFocus(state: AgentConsoleSessionState): boolean {
        return state.commandOutputsOpen;
    }

export function setCommandOutputsFilter(state: AgentConsoleSessionState, filter: string): void {
        state.commandOutputsFilter = String(filter ?? '').slice(0, 64);
        state.commandOutputsSelectedIndex = 0;
    }

export function moveCommandOutputSelection(state: AgentConsoleSessionState, delta: number): void {
        const count = state.visibleCommandOutputs.length;
        if (!count) {
            state.commandOutputsSelectedIndex = 0;
            return;
        }
        state.commandOutputsSelectedIndex = Math.max(0, Math.min(count - 1, state.commandOutputsSelectedIndex + delta));
    }

export async function copySelectedCommandOutput(state: AgentConsoleSessionState): Promise<boolean> {
        const selected = state.visibleCommandOutputs[state.commandOutputsSelectedIndex];
        if (!selected || !state.copyFocusedTextAction) {
            return Promise.resolve(false);
        }
        Promise.resolve(state.copyFocusedTextAction(
            selected.text,
            `command ${selected.command} output`
        )).catch(() => {
            return;
        });
        return Promise.resolve(true);
    }

export function scrollCommandOutputsToEdge(state: AgentConsoleSessionState, position: 'start' | 'end'): void {
        const count = state.visibleCommandOutputs.length;
        if (!count) {
            state.commandOutputsSelectedIndex = 0;
            return;
        }
        state.commandOutputsSelectedIndex = position === 'start' ? 0 : count - 1;
    }

export function scrollCommandOutputsPage(state: AgentConsoleSessionState, delta: number, pageSize?: number): void {
        const count = state.visibleCommandOutputs.length;
        if (!count) {
            state.commandOutputsSelectedIndex = 0;
            return;
        }
        const resolvedPageSize = Math.max(1, pageSize ?? state.consoleOptions.reviewDetailPageSize);
        state.moveCommandOutputSelection(delta * resolvedPageSize);
    }

export function scrollTextOverlay(state: AgentConsoleSessionState, delta: number): void {
        if (!state.textOverlay) {
            return;
        }
        const visible = state.textOverlayPageSize;
        const maxScroll = Math.max(0, state.textOverlay.lines.length - visible);
        state.textOverlay.scroll = Math.max(0, Math.min(maxScroll, state.textOverlay.scroll + delta));
    }

export function scrollTextOverlayPage(state: AgentConsoleSessionState, delta: number, pageSize?: number): void {
        if (!state.textOverlay) {
            return;
        }
        const resolvedPageSize = pageSize ?? state.consoleOptions.reviewDetailPageSize;
        state.scrollTextOverlay(delta * Math.max(1, resolvedPageSize));
    }

export function scrollTextOverlayToEdge(state: AgentConsoleSessionState, position: 'start' | 'end'): void {
        if (!state.textOverlay) {
            return;
        }
        const visible = state.textOverlayPageSize;
        state.textOverlay.scroll = position === 'start' ? 0 : Math.max(0, state.textOverlay.lines.length - visible);
    }
