import type { AgentConsoleSessionState } from './AgentConsoleSessionState';

export interface AgentConsoleMessageNavigationHost {
    state: AgentConsoleSessionState;
    transcriptNavigationController: {
        selectPreviousUser(): void;
        selectNextUser(): void;
    };
}

/**
 * Navigate to the previous/next user prompt (opencode `message.previous` /
 * `message.next`). Focusing the transcript first expands a virtual window so
 * the target row is mounted before the controller reveals it.
 */
export function navigateAgentConsoleUserMessage(host: AgentConsoleMessageNavigationHost, direction: -1 | 1): boolean {
    host.state.setMessagesFocused(true);
    if (direction < 0) {
        host.transcriptNavigationController.selectPreviousUser();
    } else {
        host.transcriptNavigationController.selectNextUser();
    }
    return true;
}
