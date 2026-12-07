import type { AgentConsoleRenderedLine } from './AgentConsoleMessageRenderers';
import { parseUnifiedDiffSections } from './AgentConsoleReviewPatch';
import { reviewLineTone } from './AgentConsoleDiffLines';
import type { AgentConsoleMarkdownTone } from './AgentConsoleMarkdown';

export const INLINE_DIFF_PREVIEW_ROWS = 4;

function diffRow(messageId: string, text: string, tone: AgentConsoleMarkdownTone): AgentConsoleRenderedLine {
    // File content is literal text, including on a terminal.
    const content = text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '�');
    return { messageId, content, ariaLabel: content, tokens: [{ text: content, tone, style: {} }], itemStyle: {}, lineStyle: {} };
}

/** Review and transcript use the same file boundaries and line semantics. */
export function projectInlineDiff(diff: unknown, messageId: string): AgentConsoleRenderedLine[] | undefined {
    if (typeof diff !== 'string' || !diff) return undefined;
    const rows: AgentConsoleRenderedLine[] = [];
    for (const section of parseUnifiedDiffSections(diff.slice(0, 8192).replace(/\r\n/g, '\n'))) {
        if (!section.additions && !section.deletions) continue;
        const heading = `${section.path} +${section.additions} −${section.deletions}`;
        rows.push(diffRow(messageId, heading, 'accent'));
        for (const text of section.lines) {
            const kind = reviewLineTone(text);
            if (kind === 'meta') continue;
            const tone = kind === 'add' ? 'diff-add' : kind === 'remove' ? 'diff-remove' : kind === 'hunk' ? 'muted' : 'code';
            rows.push(diffRow(messageId, text, tone));
            if (rows.length >= 160) {
                rows.push(diffRow(messageId, '…', 'muted'));
                return rows;
            }
        }
    }
    return rows.length ? rows : undefined;
}
