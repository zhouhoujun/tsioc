import type { AgentSessionState } from './AgentSessionState';
import { UiTranslator, formatUiNotice } from './agent-ui.i18n';
import { resolveSessionTabs } from './SessionTabList';
import { rememberClosedSessionTab } from './SessionTabNavigation';

export interface SessionTabCloseHost {
    state: AgentSessionState;
    translator?: UiTranslator | null;
    isTurnInProgress(): boolean;
    notifyBusyState(message: string): void;
    openSession(sessionId?: string): Promise<void>;
}

/**
 * Close a top-strip tab. Closing the active tab activates its previous
 * neighbour (else the next one); closing the last open tab starts a fresh
 * session. Closing any tab while its turn is running is refused so the running
 * transcript is never detached from the input.
 */
export async function closeSessionTab(host: SessionTabCloseHost, id: string): Promise<void> {
    const closingId = String(id || '').trim();
    if (!closingId) {
        return;
    }
    const state = host.state;
    if (closingId === state.sessionId && host.isTurnInProgress()) {
        host.notifyBusyState(formatUiNotice(host.translator, 'sessionSwitchBusy'));
        return;
    }
    const tabs = resolveSessionTabs(state);
    const index = tabs.findIndex(session => session.id === closingId);
    const remaining = tabs.filter(session => session.id !== closingId);
    if (tabs.some(session => session.id === closingId)) {
        rememberClosedSessionTab(state, closingId);
    }
    state.setOpenSessionIds((state.openSessionIds || []).filter(openId => openId !== closingId));
    if (closingId !== state.sessionId) {
        return;
    }
    const neighbour = remaining[Math.max(0, index - 1)] || remaining[0];
    await host.openSession(neighbour?.id);
}
