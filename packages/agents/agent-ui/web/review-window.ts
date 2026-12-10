import type { WindowedCursor } from '@tsdi/components/ui/windowed';

/** Comments whose anchored row is outside the rendered window stay detached. */
export function reviewCommentsOutsideWindow(
    window: WindowedCursor,
    comments: readonly any[],
    rows: readonly any[],
    matches: (comment: any, row: any) => boolean
): any[] {
    return comments.filter((comment: any) => !window.contains(rows.findIndex(row => matches(comment, row))));
}

/** Scroll a detached comment card back to its (now rendered) diff row. */
export function revealReviewLine(root: HTMLElement | undefined, line: number, side?: string): void {
    if (!root?.querySelector) {
        return;
    }
    const selectors = side === 'old'
        ? [
            `.agent-web-review-split-cell.is-old[data-line="${line}"]`,
            `.agent-web-review-line.is-remove[data-line="${line}"]`,
            `.agent-web-review-line[data-line="${line}"]`
        ]
        : [
            `.agent-web-review-split-cell.is-new[data-line="${line}"]`,
            `.agent-web-review-line.is-add[data-line="${line}"]`,
            `.agent-web-review-line[data-line="${line}"]`
        ];
    for (const selector of selectors) {
        const row = root.querySelector(selector) as HTMLElement | null;
        if (row) {
            row.scrollIntoView?.({ block: 'center' });
            return;
        }
    }
}
