import type { DomTranscriptFollower } from '@tsdi/components/html';
import {
    isVirtualTranscriptActive,
    isVirtualTranscriptAtTail,
    transcriptVirtualShiftMessages,
    transcriptVirtualWindowMessages,
    virtualWindowStart,
    type AgentConsoleSessionState
} from '@tsdi/agent-ui';

export interface AgentConsoleWebTranscriptWindowHost {
    state: AgentConsoleSessionState;
    follower(): DomTranscriptFollower | null;
    /** Load the next older server page (only once the window reaches row 0). */
    requestOlderMessages(): void;
}

export interface AgentConsoleWebTranscriptWindow {
    /** DOM top reached: shift the window first, page only at the oldest row. */
    onReachTop(): void;
    /** DOM bottom reached: extend the window when more messages exist below. */
    onReachBottom(): boolean;
    /** Follow state for the shared transcript (window tail != transcript tail). */
    isFollowing(): boolean;
    /** Jump to the newest message and resume following. */
    resumeLatest(): void;
}

/**
 * Browser counterpart of the terminal transcript window.
 *
 * The browser owns a native scroll position, so the mounted window is moved in
 * message steps and the follower anchors the reading row across the DOM change.
 * `isFollowing` deliberately returns false while the mounted window is not at
 * the newest message: the DOM's bottom edge is then only the window bottom, and
 * treating it as the transcript bottom would clamp the window again.
 */
export function createAgentConsoleWebTranscriptWindow(
    host: AgentConsoleWebTranscriptWindowHost
): AgentConsoleWebTranscriptWindow {
    const shift = (delta: number): boolean => {
        const { state } = host;
        if (!isVirtualTranscriptActive(state)) {
            return false;
        }
        const count = state.messages.length;
        const maxStart = Math.max(0, count - transcriptVirtualWindowMessages(state));
        const start = virtualWindowStart(state);
        const next = Math.min(maxStart, Math.max(0, start + delta));
        if (next === start) {
            return false;
        }
        const follower = host.follower();
        if (!follower || follower.anchorPending) {
            return false;
        }
        // Capture before the state write: the reactive render replaces the
        // mounted rows in the next microtask.
        follower.anchorReadingPosition();
        state.virtualWindowStart = next;
        return true;
    };

    return {
        onReachTop: () => {
            const follower = host.follower();
            if (follower?.anchorPending) {
                return;
            }
            if (shift(-transcriptVirtualShiftMessages(host.state))) {
                return;
            }
            host.requestOlderMessages();
        },
        onReachBottom: () => {
            if (!isVirtualTranscriptActive(host.state)) {
                return false;
            }
            return shift(transcriptVirtualShiftMessages(host.state));
        },
        isFollowing: () => {
            const follower = host.follower();
            if (!follower || !follower.following) {
                return false;
            }
            return isVirtualTranscriptAtTail(host.state);
        },
        resumeLatest: () => {
            const { state } = host;
            state.virtualWindowStart = -1;
            host.follower()?.resumeFollow();
            state.syncTranscriptFollowing();
            state.messagesNewCount = 0;
        }
    };
}
