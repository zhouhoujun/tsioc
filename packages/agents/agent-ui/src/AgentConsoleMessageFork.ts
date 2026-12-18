import type { AgentMessage } from '@tsdi/agent';
import { formatAgentUiNotice, type AgentUiTranslator } from './agent-ui.i18n';
import type { AgentConsoleSessionState } from './AgentConsoleSessionState';

/**
 * Session port used to branch a conversation before one of its user prompts.
 * Gateway-backed hosts fork through `session.fork`; a prompt with no history
 * above it opens a fresh session in the same workspace instead.
 */
export interface AgentConsoleMessageForkSessionService {
    forkSession?(sessionId: string, messageId?: string): Promise<string>;
    ensureSession?(): Promise<{ id?: string } | undefined>;
}

export interface AgentConsoleMessageForkHost {
    state: AgentConsoleSessionState;
    sessionService?: AgentConsoleMessageForkSessionService | null;
    translator?: AgentUiTranslator | null;
    isTurnInProgress(): boolean;
    notify(message: string): void;
    openSession(sessionId?: string): Promise<any>;
}

/**
 * Web message action "Fork from here": opens a new branch containing every
 * message before the selected user prompt and puts that prompt back in the
 * composer so it can be edited and re-sent. Mirrors the terminal edit-turn
 * branch boundary (`state.messages` previous id, fresh session for the first
 * prompt) and opencode's message fork action.
 */
export async function forkAgentConsoleMessage(
    host: AgentConsoleMessageForkHost,
    message?: Partial<AgentMessage> | null
): Promise<boolean> {
    if (host.isTurnInProgress()) {
        host.notify(formatAgentUiNotice(host.translator, 'busy'));
        return false;
    }
    const source = String(host.state?.sessionId || '').trim();
    const messageId = String(message?.id || '').trim();
    const service = host.sessionService;
    if (!source || !messageId || !service) {
        return false;
    }
    const messages = Array.isArray(host.state.messages) ? host.state.messages : [];
    const index = messages.findIndex(item => String(item?.id || '') === messageId);
    if (index < 0) {
        return false;
    }
    try {
        let branchId = '';
        if (index > 0) {
            const previousId = String(messages[index - 1]?.id || '').trim();
            branchId = previousId && service.forkSession
                ? await service.forkSession(source, previousId)
                : '';
        } else if (service.ensureSession) {
            branchId = String((await service.ensureSession())?.id || '');
        }
        if (!branchId || branchId === source) {
            host.notify(formatAgentUiNotice(host.translator, 'failedForkCurrent'));
            return false;
        }
        await host.openSession(branchId);
        const prompt = String(message?.content || '');
        host.state.setInput(prompt, prompt.length);
        host.notify(formatAgentUiNotice(host.translator, 'forkedSession', { forked: branchId }));
        return true;
    } catch {
        host.notify(formatAgentUiNotice(host.translator, 'failedForkCurrent'));
        return false;
    }
}
