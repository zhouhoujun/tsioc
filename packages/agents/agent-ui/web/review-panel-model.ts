import { reviewLineTone } from '../src/AgentConsoleDiffLines';

export interface ReviewRow {
    key: string;
    text: string;
    tone: 'add' | 'remove' | 'hunk' | 'meta' | 'context';
    lineNumber: number;
    oldNumber: number;
    newNumber: number;
    side: 'old' | 'new' | 'both';
}

export interface ReviewSplitRow {
    key: string;
    tone: 'add' | 'remove' | 'hunk' | 'meta' | 'context';
    text?: string;
    left?: ReviewRow;
    right?: ReviewRow;
}

/**
 * Project raw diff lines into numbered review rows.
 *
 * Line numbers come from the hunk header, so a unified row carries both the
 * old and new number and a monotonic side (`old`/`new`/`both`). Comment
 * anchors persist that side, which lets split view scroll back to the exact
 * column later on.
 */
export function buildReviewRows(path: string, lines: string[]): ReviewRow[] {
    let oldLine = 0;
    let newLine = 0;
    return lines.map((line, index) => {
        const text = String(line ?? '');
        const tone = reviewLineTone(text);
        const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
        let lineNumber = 0;
        let oldNumber = 0;
        let newNumber = 0;
        let side: ReviewRow['side'] = 'new';
        if (header) {
            oldLine = Number(header[1]) || 0;
            newLine = Number(header[2]) || 0;
        } else if (tone === 'meta') {
            lineNumber = 0;
        } else if (tone === 'add') {
            lineNumber = newLine;
            newNumber = newLine;
            newLine += 1;
            side = 'new';
        } else if (tone === 'remove') {
            lineNumber = oldLine;
            oldNumber = oldLine;
            oldLine += 1;
            side = 'old';
        } else {
            lineNumber = newLine;
            oldNumber = oldLine;
            newNumber = newLine;
            oldLine += 1;
            newLine += 1;
            side = 'both';
        }
        return { key: `${path}:${index}`, text, tone, lineNumber, oldNumber, newNumber, side };
    });
}

/** Pair remove/add runs into side-by-side rows; headers stay full-width. */
export function buildSplitRows(rows: ReviewRow[]): ReviewSplitRow[] {
    const result: ReviewSplitRow[] = [];
    let index = 0;
    while (index < rows.length) {
        const row = rows[index];
        if (row.tone !== 'add' && row.tone !== 'remove') {
            if (row.tone === 'hunk' || row.tone === 'meta') {
                result.push({ key: `split:${row.key}`, tone: row.tone, text: row.text });
            } else {
                result.push({ key: `split:${row.key}`, tone: row.tone, left: row, right: row });
            }
            index += 1;
            continue;
        }
        const removes: ReviewRow[] = [];
        const adds: ReviewRow[] = [];
        while (index < rows.length && rows[index].tone === 'remove') {
            removes.push(rows[index++]);
        }
        while (index < rows.length && rows[index].tone === 'add') {
            adds.push(rows[index++]);
        }
        const count = Math.max(removes.length, adds.length);
        for (let offset = 0; offset < count; offset += 1) {
            result.push({
                key: `split:${row.key}:${offset}`,
                tone: removes[offset] ? 'remove' : 'add',
                left: removes[offset],
                right: adds[offset]
            });
        }
    }
    return result;
}

/** Map a `reviewLineCommentsError` code onto its i18n key. */
export function reviewCommentErrorKey(code: string): string {
    if (!code) {
        return '';
    }
    if (code === 'load-failed') return 'reviewCommentErrorLoad';
    if (code === 'delete-failed') return 'reviewCommentErrorDelete';
    if (code === 'unavailable') return 'reviewCommentErrorUnavailable';
    if (code === 'path' || code === 'body' || code === 'range') return 'reviewCommentErrorInvalid';
    return 'reviewCommentErrorSave';
}

/** `L3` or `L3-5` for a persisted comment range. */
export function reviewLineRangeLabel(comment: any): string {
    const start = Number(comment?.startLine) || 0;
    const end = Number(comment?.endLine) || start;
    return end > start ? `L${start}-${end}` : `L${start}`;
}

/**
 * Resolve `@` mentions for review comments through the same workspace provider
 * the composer uses. The line-comment editor owns token/popup handling and adds
 * the leading `@` itself, so labels are returned bare.
 */
export function createReviewMentionSource(
    state: any
): ((query: string, signal: AbortSignal) => Promise<string[]>) | undefined {
    const resolver = state?.workspaceMentionResolver;
    const workspace = String(state?.workspace || '');
    if (!resolver || typeof resolver.resolveSuggestions !== 'function' || !workspace) {
        return undefined;
    }
    return async (query: string, signal: AbortSignal): Promise<string[]> => {
        if (signal?.aborted) {
            return [];
        }
        const suggestions = await resolver.resolveSuggestions(workspace, `@${String(query ?? '')}`, 8);
        if (signal?.aborted) {
            return [];
        }
        return (Array.isArray(suggestions) ? suggestions : [])
            .map((item: any) => String(item?.value || item?.label || '').replace(/^@+/, ''))
            .filter(Boolean);
    };
}
