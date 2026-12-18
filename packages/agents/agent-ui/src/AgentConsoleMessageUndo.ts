import type { AgentMessage } from '@tsdi/agent';
import { formatAgentUiNotice, type AgentUiTranslator } from './agent-ui.i18n';
import type { AgentConsoleSessionState } from './AgentConsoleSessionState';

export interface AgentConsoleMessageUndoHost {
    state: AgentConsoleSessionState;
    translator?: AgentUiTranslator | null;
    isTurnInProgress(): boolean;
    notify(message: string): void;
    runUndoCommand(): Promise<void> | void;
}

function isUserPrompt(message: Partial<AgentMessage> | null | undefined): boolean {
    if (String(message?.role || '').toLowerCase() !== 'user') {
        return false;
    }
    const id = String(message?.id || '').trim();
    if (!id || id.startsWith('__')) {
        return false;
    }
    const metadata: any = (message as any)?.metadata || {};
    return metadata.uiKind !== 'command-execution';
}

/**
 * Web message action "Undo": opencode offers Undo on the newest delivered user
 * prompt (older prompts use Revert in opencode; turns without a checkpoint
 * cannot be truncated safely yet). Delegates to the same `/undo` path so the
 * turn is reverted, files restored and the prompt returned to the composer.
 */
export async function undoAgentConsoleMessage(
    host: AgentConsoleMessageUndoHost,
    message?: Partial<AgentMessage> | null
): Promise<boolean> {
    if (host.isTurnInProgress()) {
        host.notify(formatAgentUiNotice(host.translator, 'busy'));
        return false;
    }
    if (!isUserPrompt(message)) {
        return false;
    }
    const messageId = String(message?.id || '').trim();
    const messages = Array.isArray(host.state?.messages) ? host.state.messages : [];
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        if (!isUserPrompt(messages[index])) {
            continue;
        }
        if (String(messages[index]?.id || '').trim() !== messageId) {
            return false;
        }
        await host.runUndoCommand();
        return true;
    }
    return false;
}
