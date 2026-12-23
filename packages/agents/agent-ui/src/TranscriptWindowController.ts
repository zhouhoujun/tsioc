import type { AgentSessionState } from './AgentSessionState';
import { MessagesPanelComponent } from './MessageListPanels';
import { loadOlderSessionMessages } from './SessionHistoryPaging';
import { isVirtualTranscriptActive, syncTranscriptVirtualWindow } from './TranscriptVirtualization';

export interface TranscriptWindowHost {
    state: AgentSessionState;
    surfaceAccessor?: any;
    componentRef?: { hostView?: { query?(type: any): { instance?: any } | undefined } } | null;
    translator?: any;
    sessionService?: any;
}

/**
 * Shift the mounted history window when the reader reaches its edge. The state
 * check runs before querying the message panel so short sessions (which keep
 * the full transcript) pay nothing on ordinary wheel events.
 */
export function syncConsoleTranscriptWindow(host: TranscriptWindowHost, atTop = false): boolean {
    if (!host.state || !isVirtualTranscriptActive(host.state)) {
        return false;
    }
    const panel = host.componentRef?.hostView?.query?.(MessagesPanelComponent)?.instance as MessagesPanelComponent | undefined;
    if (!panel) {
        return false;
    }
    return syncTranscriptVirtualWindow({
        state: host.state,
        panel: { items: panel.renderedMessageItems },
        surfaceAccessor: host.surfaceAccessor
    }, atTop);
}

/**
 * Viewport-top wheel: move the mounted window toward older loaded messages
 * first; only request a server page once the window starts at the oldest row.
 */
export function handleConsoleTranscriptViewportTop(host: TranscriptWindowHost): void {
    if (syncConsoleTranscriptWindow(host, true)) {
        return;
    }
    void loadOlderSessionMessages({
        state: host.state,
        translator: host.translator,
        surfaceAccessor: host.surfaceAccessor,
        sessionService: host.sessionService
    });
}
