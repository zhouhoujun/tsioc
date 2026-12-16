import {
    buildReviewRows,
    buildSplitRows,
    foldContextRuns,
    placeReviewInlineComments,
    reviewCommentMatchesRow,
    reviewCommentMatchesSplitRow
} from './review-panel-model';
import { reviewCommentsOutsideWindow, type ReviewViewportRange } from './review-window';

/**
 * Row/placement caches for the Web review panel.
 *
 * The panel renders a windowed slice of a diff that can contain thousands of
 * lines. Framework `@Computed()` properties would record one dependency per
 * line, making every read walk the whole patch; these caches validate from
 * cheap inputs instead and keep a click/render proportional to the mounted
 * window rather than the file size.
 */
export class AgentWebReviewRowCache {
    private rowsCache?: { revision: string; path: string; length: number; first: any; last: any; rows: any[] };
    private visibleRowsCache?: { source: any[]; collapse: boolean; rows: any[]; folds: any[] };
    private splitRowsCache?: { source: any[]; rows: any[] };
    private unifiedRowsCache?: { source: any[]; comments: string; rows: any[] };
    private splitReviewRowsCache?: { source: any[]; comments: string; rows: any[] };
    private unplacedCache?: { source: any[]; comments: string; start: number; end: number; matches: (comment: any, row: any) => boolean; rows: any[] };

    rows(section: any, revision: string): any[] {
        const lines = Array.isArray(section?.lines) ? section.lines : [];
        const path = String(section?.path || '');
        const length = lines.length;
        const first = length ? lines[0] : '';
        const last = length ? lines[length - 1] : '';
        const cached = this.rowsCache;
        if (cached
            && cached.revision === revision
            && cached.path === path
            && cached.length === length
            && cached.first === first
            && cached.last === last) {
            return cached.rows;
        }
        const rows = buildReviewRows(path, lines);
        this.rowsCache = { revision, path, length, first, last, rows };
        return rows;
    }

    visibleRows(source: any[], collapse: boolean): { rows: any[]; folds: any[] } {
        const cached = this.visibleRowsCache;
        if (cached && cached.source === source && cached.collapse === collapse) {
            return { rows: cached.rows, folds: cached.folds };
        }
        const { rows, folds } = foldContextRuns(source, collapse);
        this.visibleRowsCache = { source, collapse, rows, folds };
        return { rows, folds };
    }

    unifiedRows(source: any[], comments: any[]): any[] {
        const commentsKey = this.commentsKey(comments);
        const cached = this.unifiedRowsCache;
        if (cached && cached.source === source && cached.comments === commentsKey) {
            return cached.rows;
        }
        const rows = placeReviewInlineComments(comments, source, reviewCommentMatchesRow).rows;
        this.unifiedRowsCache = { source, comments: commentsKey, rows };
        return rows;
    }

    splitRows(source: any[]): any[] {
        const cached = this.splitRowsCache;
        if (cached && cached.source === source) {
            return cached.rows;
        }
        const rows = buildSplitRows(source);
        this.splitRowsCache = { source, rows };
        return rows;
    }

    splitReviewRows(source: any[], comments: any[]): any[] {
        const commentsKey = this.commentsKey(comments);
        const cached = this.splitReviewRowsCache;
        if (cached && cached.source === source && cached.comments === commentsKey) {
            return cached.rows;
        }
        const rows = placeReviewInlineComments(comments, source, reviewCommentMatchesSplitRow).rows;
        this.splitReviewRowsCache = { source, comments: commentsKey, rows };
        return rows;
    }

    unplaced(
        source: any[],
        comments: any[],
        range: ReviewViewportRange,
        matches: (comment: any, row: any) => boolean = reviewCommentMatchesRow
    ): any[] {
        const commentsKey = this.commentsKey(comments);
        const start = range.start;
        const end = range.end;
        const cached = this.unplacedCache;
        if (cached
            && cached.source === source
            && cached.comments === commentsKey
            && cached.start === start
            && cached.end === end
            && cached.matches === matches) {
            return cached.rows;
        }
        const rows = reviewCommentsOutsideWindow(range, comments, source, matches);
        this.unplacedCache = { source, comments: commentsKey, start, end, matches, rows };
        return rows;
    }

    /**
     * Placement depends on comment anchors, but rendered cards also carry the
     * body: an edited comment must invalidate the cache or the inline card
     * keeps showing the previous text.
     */
    private commentsKey(comments: any[]): string {
        return comments.map(comment =>
            `${comment?.id}:${comment?.side}:${comment?.startLine}:${comment?.endLine}:${comment?.body}`).join('|');
    }
}
