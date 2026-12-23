import { dismissBackgroundPanels } from './DialogExclusivity';
import type { CommandOutputEntry, AgentSessionState } from './AgentSessionState';
import { AGENT_CONSOLE_COMMAND_OUTPUT_RING_CAP } from './AgentSessionState';
import type { CommandOutputStore } from './CommandOutputHistory';
import type { AgentCommandOutputHistoryEntry } from './CommandOutputHistory';
import type { TextOverlayState } from './StateTypes';
import { redactCommandOutputSecret } from './CommandOutputHistory';
import { layoutPairOverlay, pairingOverlayBodyRows } from './PairOverlay';

export function setNotice(state: AgentSessionState, message: string): void {
        state.notice = message;
    }

export function openTextOverlay(state: AgentSessionState, title: string, lines: string[], visibleLines?: number, back?: () => void, pairing?: { qr?: string; links: string[] }): void {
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
export function reflowTextOverlay(state: { textOverlay?: TextOverlayState | null; tabStripColumns?: number; maxOverlayVisibleLines?: number; terminalRows?: number; syncDerivedInputFocus?: () => void }): void {
        const overlay = state.textOverlay;
        const pairing = overlay?.pairing;
        if (!overlay || !pairing) {
            return;
        }
        const pairingCap = pairingOverlayBodyRows(state.terminalRows);
        const pageBudget = pairingCap > 0
            ? pairingCap
            : Math.max(0, Math.floor(Number(state.maxOverlayVisibleLines) || 0));
        const layout = layoutPairOverlay({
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

export function closeTextOverlay(state: AgentSessionState, restoreParent = false): void {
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

export function hasTextOverlayFocus(state: AgentSessionState): boolean {
        return !!state.textOverlay;
    }

export function pushCommandOutput(state: AgentSessionState, command: string, text: string, kind: CommandOutputEntry['kind'] = 'result'): string {
        const body = String(text ?? '').trim();
        if (!body || !String(command ?? '').trim()) {
            return '';
        }
        const entry: CommandOutputEntry = {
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

export function persistCommandOutput(state: AgentSessionState, entry: CommandOutputEntry): Promise<void> {
        const store = state.commandOutputStore;
        if (!store) {
            return Promise.resolve();
        }
        const execution = state.latestCommandExecution;
        const historyEntry: AgentCommandOutputHistoryEntry = {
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

export function setCommandOutputStore(state: AgentSessionState, store: CommandOutputStore | undefined): void {
        state.commandOutputStore = store;
    }

export async function loadCommandOutputHistory(state: AgentSessionState): Promise<void> {
        const store = state.commandOutputStore;
        if (!store) {
            return;
        }
        const page = await store.list({ sessionId: state.sessionId, limit: AGENT_CONSOLE_COMMAND_OUTPUT_RING_CAP });
        if (page.items.length) {
            state.commandOutputs = page.items.slice(0, AGENT_CONSOLE_COMMAND_OUTPUT_RING_CAP) as unknown as CommandOutputEntry[];
        }
    }

export function openCommandOutputs(state: AgentSessionState): void {
        dismissBackgroundPanels(state, 'commandOutputs');
        state.commandOutputsOpen = true;
        state.commandOutputsFilter = '';
        state.commandOutputsFilterMode = false;
        state.commandOutputsSelectedIndex = 0;
        state.syncDerivedInputFocus();
    }

export function closeCommandOutputs(state: AgentSessionState): void {
        if (!state.commandOutputsOpen) {
            return;
        }
        state.commandOutputsOpen = false;
        state.commandOutputsFilter = '';
        state.commandOutputsFilterMode = false;
        state.commandOutputsSelectedIndex = 0;
        state.syncDerivedInputFocus();
    }

export function toggleCommandOutputs(state: AgentSessionState): void {
        if (state.commandOutputsOpen) {
            state.closeCommandOutputs();
        } else {
            state.openCommandOutputs();
        }
    }

export function hasCommandOutputsFocus(state: AgentSessionState): boolean {
        return state.commandOutputsOpen;
    }

export function setCommandOutputsFilter(state: AgentSessionState, filter: string): void {
        state.commandOutputsFilter = String(filter ?? '').slice(0, 64);
        state.commandOutputsSelectedIndex = 0;
    }

export function moveCommandOutputSelection(state: AgentSessionState, delta: number): void {
        const count = state.visibleCommandOutputs.length;
        if (!count) {
            state.commandOutputsSelectedIndex = 0;
            return;
        }
        state.commandOutputsSelectedIndex = Math.max(0, Math.min(count - 1, state.commandOutputsSelectedIndex + delta));
    }

export async function copySelectedCommandOutput(state: AgentSessionState): Promise<boolean> {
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

export function scrollCommandOutputsToEdge(state: AgentSessionState, position: 'start' | 'end'): void {
        const count = state.visibleCommandOutputs.length;
        if (!count) {
            state.commandOutputsSelectedIndex = 0;
            return;
        }
        state.commandOutputsSelectedIndex = position === 'start' ? 0 : count - 1;
    }

export function scrollCommandOutputsPage(state: AgentSessionState, delta: number, pageSize?: number): void {
        const count = state.visibleCommandOutputs.length;
        if (!count) {
            state.commandOutputsSelectedIndex = 0;
            return;
        }
        const resolvedPageSize = Math.max(1, pageSize ?? state.consoleOptions.reviewDetailPageSize);
        state.moveCommandOutputSelection(delta * resolvedPageSize);
    }

export function scrollTextOverlay(state: AgentSessionState, delta: number): void {
        if (!state.textOverlay) {
            return;
        }
        const visible = state.textOverlayPageSize;
        const maxScroll = Math.max(0, state.textOverlay.lines.length - visible);
        state.textOverlay.scroll = Math.max(0, Math.min(maxScroll, state.textOverlay.scroll + delta));
    }

export function scrollTextOverlayPage(state: AgentSessionState, delta: number, pageSize?: number): void {
        if (!state.textOverlay) {
            return;
        }
        const resolvedPageSize = pageSize ?? state.consoleOptions.reviewDetailPageSize;
        state.scrollTextOverlay(delta * Math.max(1, resolvedPageSize));
    }

export function scrollTextOverlayToEdge(state: AgentSessionState, position: 'start' | 'end'): void {
        if (!state.textOverlay) {
            return;
        }
        const visible = state.textOverlayPageSize;
        state.textOverlay.scroll = position === 'start' ? 0 : Math.max(0, state.textOverlay.lines.length - visible);
    }
