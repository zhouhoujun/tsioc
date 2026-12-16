export interface ReviewViewportRange {
    start: number;
    end: number;
}

/** Comments whose anchored row is outside the rendered viewport range. */
export function reviewCommentsOutsideWindow(
    range: ReviewViewportRange,
    comments: readonly any[],
    rows: readonly any[],
    matches: (comment: any, row: any) => boolean
): any[] {
    return comments.filter((comment: any) => {
        const index = rows.findIndex(row => matches(comment, row));
        return index < range.start || index >= range.end;
    });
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
