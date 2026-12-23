import { nextWordEnd, previousWordStart } from '@tsdi/components/ui/input';
import type { PendingAttachment, AgentSessionState } from './AgentSessionState';

export function setInput(state: AgentSessionState, value: string, cursor = value.length): void {
        state.input = value;
        state.inputCursor = state.clampCursor(state.input, cursor);
        // Editing over a paste placeholder drops that run immediately; an
        // orphaned part must never expand later just because the placeholder
        // text was retyped by hand.
        if (state.pastedTextParts?.length) {
            const remaining = state.pastedTextParts.filter(part => part.placeholder && value.includes(part.placeholder));
            if (remaining.length !== state.pastedTextParts.length) {
                state.pastedTextParts = remaining;
            }
        }
        state.refreshInputSuggestions();
        state.syncDerivedInputFocus();
    }

export function setPlanNudgesEnabled(state: AgentSessionState, enabled: boolean): void {
        state.planNudgesEnabled = enabled;
    }

export function setInputCursor(state: AgentSessionState, cursor: number): void {
        state.inputCursor = state.clampCursor(state.input, cursor);
        state.refreshInputSuggestions();
        state.syncDerivedInputFocus();
    }

export function moveInputCursor(state: AgentSessionState, delta: number): void {
        state.suppressSuggestionMenu = true;
        state.setInputCursor(state.inputCursor + delta);
    }

export function moveInputCursorToEdge(state: AgentSessionState, position: 'start' | 'end'): void {
        state.suppressSuggestionMenu = true;
        state.setInputCursor(position === 'start' ? 0 : state.input.length);
    }

export function moveInputCursorByWord(state: AgentSessionState, delta: number): void {
        state.suppressSuggestionMenu = true;
        const cursor = delta < 0
            ? previousWordStart(state.input, state.inputCursor)
            : nextWordEnd(state.input, state.inputCursor);
        state.setInputCursor(cursor);
    }

export function deleteInputWord(state: AgentSessionState, direction: -1 | 1): void {
        const value = state.input;
        const cursor = state.inputCursor;
        if (direction < 0) {
            const start = previousWordStart(value, cursor);
            state.setInput(`${value.slice(0, start)}${value.slice(cursor)}`, start);
            return;
        }
        const end = nextWordEnd(value, cursor);
        state.setInput(`${value.slice(0, cursor)}${value.slice(end)}`, cursor);
    }

export function killInputToEdge(state: AgentSessionState, edge: 'start' | 'end'): void {
        if (edge === 'start') {
            state.setInput(state.input.slice(state.inputCursor), 0);
            return;
        }
        state.setInput(state.input.slice(0, state.inputCursor), state.inputCursor);
    }

export function setMessagesFocused(state: AgentSessionState, focused: boolean): void {
        state.messagesFocused = !!focused;
        state.syncDerivedInputFocus();
    }

export function setTranscriptFollowProvider(state: AgentSessionState, provider?: () => boolean): void {
        state.transcriptFollowProvider = provider;
    }

export function syncTranscriptFollowing(state: AgentSessionState): void {
        const following = state.transcriptFollowProvider ? state.transcriptFollowProvider() : true;
        state.transcriptFollowing = following;
        if (following) {
            state.messagesNewCount = 0;
        }
    }

export function setInputPlaceholder(state: AgentSessionState, value: string): void {
        state.inputPlaceholder = String(value || '').trim();
    }

export function setPendingAttachments(state: AgentSessionState, attachments: PendingAttachment[]): void {
        state.pendingAttachments = attachments.slice();
    }

export function appendPendingAttachment(state: AgentSessionState, attachment: PendingAttachment): void {
        state.pendingAttachments = [...state.pendingAttachments, attachment];
    }

export function clearPendingAttachments(state: AgentSessionState): void {
        if (!state.pendingAttachments.length) {
            return;
        }
        state.pendingAttachments = [];
    }
