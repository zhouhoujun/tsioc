/** Persisted line comments for the active review file. */
export function reviewLineComments(state: any, path: string): any[] {
    const direct = typeof state?.getReviewLineComments === 'function'
        ? state.getReviewLineComments(path)
        : null;
    if (Array.isArray(direct)) {
        return direct;
    }
    return (state?.reviewLineComments || [])
        .filter((comment: any) => comment?.path === path)
        .slice()
        .sort((left: any, right: any) => Number(left.startLine) - Number(right.startLine));
}

/**
 * Counts comments per path for the file list. The list renders the count three
 * times per row, so rebuild the index only when the comment array changes.
 */
export class AgentWebReviewCommentCounts {
    private cache?: { source: any[]; length: number; counts: Map<string, number> };

    count(state: any, path: string): number {
        const source = state?.reviewLineComments;
        if (Array.isArray(source)) {
            if (this.cache?.source !== source || this.cache?.length !== source.length) {
                const counts = new Map<string, number>();
                for (const comment of source) {
                    const key = String(comment?.path || '');
                    counts.set(key, (counts.get(key) || 0) + 1);
                }
                this.cache = { source, length: source.length, counts };
            }
            return this.cache.counts.get(path) || 0;
        }
        const direct = typeof state?.getReviewLineComments === 'function'
            ? state.getReviewLineComments(path)
            : null;
        return Array.isArray(direct) ? direct.length : 0;
    }
}
