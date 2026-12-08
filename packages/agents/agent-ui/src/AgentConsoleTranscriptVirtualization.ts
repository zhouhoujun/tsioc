import type { AgentConsoleSessionState } from './AgentConsoleSessionState';
import type { AgentConsoleRenderedMessageItem } from './AgentConsoleMessageRenderers';
import { messageIndexAtRow, trailingMessageRows, virtualWindowRows } from './AgentConsoleTranscriptVirtualPanel';

/** Messages kept mounted while reading history in the terminal viewport. */
export const TRANSCRIPT_VIRTUAL_WINDOW_MESSAGES = 160;
/** Messages moved in/out when the reading window reaches an edge. */
export const TRANSCRIPT_VIRTUAL_SHIFT_MESSAGES = 40;
/** Rows from a window edge that trigger a shift. */
export const TRANSCRIPT_VIRTUAL_EDGE_ROWS = 8;
/** Ordinary short sessions keep the existing tail/full behaviour. */
export const TRANSCRIPT_VIRTUAL_THRESHOLD_MESSAGES = 120;

export interface AgentConsoleVirtualTranscriptPanel {
    readonly items: readonly AgentConsoleRenderedMessageItem[];
}

export interface AgentConsoleVirtualTranscriptSurface {
    getViewportScrollOffset?(): number;
    getTerminalViewportRows?(): number;
    queueViewportOffset?(offsetRows: number): void;
}

export interface AgentConsoleVirtualTranscriptHost {
    state: AgentConsoleSessionState;
    panel?: AgentConsoleVirtualTranscriptPanel | null;
    surfaceAccessor?: AgentConsoleVirtualTranscriptSurface | null;
}

/**
 * Viewport history virtualisation for the terminal.
 *
 * The transcript surface tracks a reading distance from the latest row, so a
 * window can stay tail-anchored while following and shift toward older rows
 * when the reader reaches its top. Only mounted messages are laid out, which
 * keeps a history page load bounded by the window instead of the whole loaded
 * transcript. The scrollback layout and the web DOM keep the full transcript.
 */
export function isVirtualTranscriptActive(state: AgentConsoleSessionState): boolean {
    return !(state as any).webHost
        && state.messageLayout === 'viewport'
        && !state.transcriptFollowing
        && !state.messagesFocused
        && !state.messageDetailOpen
        && !state.timelineMode
        && state.messages.length > TRANSCRIPT_VIRTUAL_THRESHOLD_MESSAGES;
}

export function virtualWindowStart(state: AgentConsoleSessionState): number {
    const count = state.messages.length;
    const maxStart = Math.max(0, count - TRANSCRIPT_VIRTUAL_WINDOW_MESSAGES);
    const start = Number(state.virtualWindowStart);
    if (!Number.isFinite(start) || start < 0) {
        return maxStart;
    }
    return Math.min(Math.max(0, Math.floor(start)), maxStart);
}

/** Move the window so a target message is mounted; true when it moved. */
export function ensureVirtualMessageMounted(
    state: AgentConsoleSessionState,
    messages: readonly { id?: string }[],
    messageId: string
): boolean {
    if (!isVirtualTranscriptActive(state)) {
        return false;
    }
    const id = String(messageId || '').trim();
    if (!id) {
        return false;
    }
    const index = messages.findIndex(message => String(message?.id || '') === id);
    if (index < 0) {
        return false;
    }
    const start = virtualWindowStart(state);
    if (index >= start && index < start + TRANSCRIPT_VIRTUAL_WINDOW_MESSAGES) {
        return false;
    }
    const maxStart = Math.max(0, messages.length - TRANSCRIPT_VIRTUAL_WINDOW_MESSAGES);
    state.virtualWindowStart = Math.min(
        maxStart,
        Math.max(0, index - Math.floor(TRANSCRIPT_VIRTUAL_WINDOW_MESSAGES / 2))
    );
    return true;
}

/**
 * Keep the reading row stable while the mounted window moves.
 *
 * Returns true when the window moved; a caller at the top then waits for the
 * next wheel instead of loading a page. Older rows are added above and newer
 * rows dropped below, so the reading distance shrinks by the dropped rows
 * (already rendered and therefore known).
 */
export function syncTranscriptVirtualWindow(host: AgentConsoleVirtualTranscriptHost, atTop = false): boolean {
    const { state, panel, surfaceAccessor } = host;
    if (!state || !panel || !isVirtualTranscriptActive(state)) {
        return false;
    }
    const count = state.messages.length;
    const maxStart = Math.max(0, count - TRANSCRIPT_VIRTUAL_WINDOW_MESSAGES);
    const offset = Math.max(0, Number(surfaceAccessor?.getViewportScrollOffset?.()) || 0);
    const viewportRows = Math.max(12, Math.floor(Number(surfaceAccessor?.getTerminalViewportRows?.()) || 0) || 24);
    const rows = virtualWindowRows(panel.items);

    // First activation (or after leaving follow): pick the window around the
    // reading row instead of assuming the tail.
    if (!Number.isFinite(Number(state.virtualWindowStart)) || Number(state.virtualWindowStart) < 0) {
        const topRow = Math.max(0, rows - offset - viewportRows);
        const index = messageIndexAtRow(panel.items, topRow);
        const around = Math.max(0, (index ?? count - 1) - Math.floor(TRANSCRIPT_VIRTUAL_SHIFT_MESSAGES / 2));
        state.virtualWindowStart = Math.min(maxStart, around);
        return false;
    }

    const start = virtualWindowStart(state);
    const end = Math.min(count, start + TRANSCRIPT_VIRTUAL_WINDOW_MESSAGES);
    const topRow = rows - offset - viewportRows;
    const atWindowTop = topRow <= TRANSCRIPT_VIRTUAL_EDGE_ROWS;
    const atWindowBottom = offset <= TRANSCRIPT_VIRTUAL_EDGE_ROWS;

    if ((atTop || atWindowTop) && start > 0) {
        const shift = Math.min(TRANSCRIPT_VIRTUAL_SHIFT_MESSAGES, start);
        const nextStart = start - shift;
        const nextEnd = Math.min(count, nextStart + TRANSCRIPT_VIRTUAL_WINDOW_MESSAGES);
        const dropped = Math.max(0, end - nextEnd);
        const droppedRows = dropped > 0 ? trailingMessageRows(panel.items, dropped) : 0;
        state.virtualWindowStart = nextStart;
        surfaceAccessor?.queueViewportOffset?.(Math.max(0, offset - droppedRows));
        return true;
    }

    if (atWindowBottom && end < count && !atTop) {
        const shift = Math.min(TRANSCRIPT_VIRTUAL_SHIFT_MESSAGES, count - end);
        state.virtualWindowStart = Math.min(maxStart, start + shift);
        // We were already within the edge budget; land on the extended bottom
        // so the next wheel continues through the newly added rows.
        surfaceAccessor?.queueViewportOffset?.(0);
        return true;
    }
    return false;
}
