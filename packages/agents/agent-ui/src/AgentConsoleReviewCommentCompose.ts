import type { AgentConsoleReviewCommentTarget } from './AgentConsoleReviewCommentTypes';
import type { AgentConsoleSessionState } from './AgentConsoleSessionState';
import { formatAgentUiNotice } from './agent-ui.i18n';

/**
 * Compose a review line comment from the TUI review panel.
 *
 * `c` anchors a draft to the selected hunk, reuses the composer (so `@file`
 * mentions and editing work exactly like a prompt), and the next submit saves
 * the comment instead of starting a turn. This closes the terminal gap with
 * the Web inline line-comment editor without adding a second text widget.
 */
export function resolveReviewCommentTarget(state: AgentConsoleSessionState): AgentConsoleReviewCommentTarget | undefined {
    if (!state.reviewOpen) {
        return undefined;
    }
    const section = state.selectedReviewFileSection;
    const path = String(section?.path || '').trim();
    if (!section || !path) {
        return undefined;
    }
    const hunks = state.parseReviewHunks(section);
    if (!hunks.length) {
        return undefined;
    }
    const index = Math.max(0, Math.min(hunks.length - 1, Number(state.selectedReviewHunkIndex) || 0));
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(String(hunks[index].header || ''));
    if (!match) {
        return undefined;
    }
    const oldStart = Math.max(1, Number(match[1]) || 1);
    const newStart = Math.max(1, Number(match[2]) || 1);
    // A deletion-only hunk has no new-side line; anchor the comment to the old side.
    const newCount = match[3] === undefined ? 1 : Number(match[3]);
    const side: 'old' | 'new' = newCount === 0 ? 'old' : 'new';
    const line = side === 'old' ? oldStart : newStart;
    return { path, startLine: line, endLine: line, side };
}

/** `c` in the review panel: keep the review open and let the composer type a comment. */
export function beginReviewCommentCompose(state: AgentConsoleSessionState): boolean {
    if (!state.reviewOpen) {
        return false;
    }
    const target = resolveReviewCommentTarget(state);
    if (!target) {
        state.setNotice(formatAgentUiNotice(state.translator, 'reviewCommentNoLine'));
        return true;
    }
    state.reviewCommentTarget = target;
    state.focusLayers.beginReviewCommand();
    state.setInput('', 0);
    state.setNotice(formatAgentUiNotice(state.translator, 'reviewCommentCompose', {
        path: target.path,
        line: target.startLine
    }));
    return true;
}

/**
 * Consume the composer draft when a review comment is pending. Returns false
 * when the submit is a normal prompt, so the turn path is untouched.
 */
export async function consumeReviewCommentDraft(state: AgentConsoleSessionState): Promise<boolean> {
    const target = state.reviewCommentTarget;
    if (!target) {
        return false;
    }
    state.reviewCommentTarget = undefined;
    const body = String(state.input || '').trim();
    state.setInput('', 0);
    state.focusLayers.endReviewCommand();
    state.syncDerivedInputFocus();
    if (!body) {
        state.setNotice(formatAgentUiNotice(state.translator, 'reviewCommentCancelled'));
        return true;
    }
    const saved = await state.saveReviewLineComment?.({ ...target, body });
    state.setNotice(formatAgentUiNotice(state.translator, saved ? 'reviewCommentSaved' : 'reviewCommentSaveFailed'));
    return true;
}
