import { projectInlineDiff } from './AgentConsoleInlineDiff';
import type { AgentConsoleRenderedLine } from './AgentConsoleMessageRenderers';

/** Keep the approval prompt small enough for a 24-row terminal. */
export const APPROVAL_DIFF_PREVIEW_ROWS = 6;

/**
 * Project the runtime's bounded approval diff into rendered rows.
 *
 * `ToolApprovalManager` builds the diff from the tool input before the tool
 * runs; this keeps file parsing out of the UI and lets TUI/Web share the same
 * inline-diff line semantics and tones.
 */
export function projectApprovalDiff(
    diffPreview: unknown,
    messageId: string,
    maxRows = APPROVAL_DIFF_PREVIEW_ROWS
): AgentConsoleRenderedLine[] | undefined {
    if (typeof diffPreview !== 'string' || !diffPreview) {
        return undefined;
    }
    const rows = projectInlineDiff(diffPreview, messageId);
    if (!rows?.length) {
        return undefined;
    }
    const limit = Math.max(1, Math.floor(maxRows));
    if (rows.length <= limit) {
        return rows;
    }
    // Reserve a row for the continuation marker so the prompt never grows past
    // the requested budget.
    return [...rows.slice(0, Math.max(1, limit - 1)), {
        messageId,
        content: '…',
        ariaLabel: '…',
        tokens: [{ text: '…', tone: 'muted', style: {} }],
        itemStyle: {},
        lineStyle: {}
    }];
}
