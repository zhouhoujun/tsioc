import { installStyleSheet } from '@tsdi/components/ui/common';

export const LINE_COMMENT_STYLE_ID = 'tsdi-line-comment-styles';

export const LINE_COMMENT_CSS = `
.ui-line-comment {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-2, 8px);
    padding: var(--ui-density-pad-y, 0.35em) var(--ui-density-pad-x, 0.6ch);
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-card-radius, var(--ui-radius, 4px));
    background: var(--ui-card-bg, transparent);
    color: inherit;
    min-width: 0;
}
.ui-line-comment.is-clickable { cursor: pointer; }
.ui-line-comment.is-clickable:hover { border-color: var(--ui-focus-ring, var(--ui-accent-fg, currentColor)); }
.ui-line-comment.is-clickable:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: 1px;
}
.ui-line-comment-body { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 0.25ch; }
.ui-line-comment-text,
.ui-line-comment-content { min-width: 0; overflow-wrap: anywhere; }
.ui-line-comment-selection { color: var(--ui-muted-fg, inherit); font-size: 0.85em; }
.ui-line-comment-actions { flex: none; display: flex; align-items: center; gap: 0.5ch; }
.ui-line-comment-actions:empty { display: none; }
`;

export function installLineCommentStyles(doc?: Document | null): void {
    installStyleSheet(doc, LINE_COMMENT_STYLE_ID, LINE_COMMENT_CSS);
}
