/**
 * A review comment draft anchored to the hunk the user is looking at. Kept in
 * its own tiny module so the session state type hub does not grow for a
 * transient composer draft.
 */
export interface AgentConsoleReviewCommentTarget {
    path: string;
    startLine: number;
    endLine: number;
    side: 'old' | 'new';
}
