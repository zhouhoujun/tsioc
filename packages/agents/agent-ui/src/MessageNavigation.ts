import type { AgentSessionState } from './AgentSessionState';

export interface MessageNavigationHost {
    state: AgentSessionState;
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
export function navigateUserMessage(host: MessageNavigationHost, direction: -1 | 1): boolean {
    host.state.setMessagesFocused(true);
    if (direction < 0) {
        host.transcriptNavigationController.selectPreviousUser();
    } else {
        host.transcriptNavigationController.selectNextUser();
    }
    return true;
}
