import { installStyleSheet } from '@tsdi/components/ui/common';

export const LINE_COMMENT_EDITOR_STYLE_ID = 'tsdi-line-comment-editor-styles';

export const LINE_COMMENT_EDITOR_CSS = `
.ui-line-comment-editor {
    display: flex;
    flex-direction: column;
    gap: 0.5ch;
    padding: var(--ui-density-pad-y, 0.35em) var(--ui-density-pad-x, 0.6ch);
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-card-radius, var(--ui-radius, 4px));
    background: var(--ui-card-bg, transparent);
    min-width: 0;
}
.ui-line-comment-editor-input {
    width: 100%;
    box-sizing: border-box;
    resize: vertical;
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-control-radius, 4px);
    background: var(--ui-input-bg, transparent);
    color: inherit;
    font: inherit;
    padding: 0.35em 0.5ch;
}
.ui-line-comment-editor-input:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: -1px;
}
.ui-line-comment-editor-mentions {
    display: flex;
    flex-direction: column;
    max-height: 12em;
    overflow-y: auto;
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-control-radius, 4px);
    background: var(--ui-overlay-bg, var(--ui-card-bg, transparent));
}
.ui-line-comment-editor-mention {
    padding: 0.15em 0.5ch;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    white-space: nowrap;
}
.ui-line-comment-editor-mention.is-active { background: var(--ui-selected-bg, transparent); }
.ui-line-comment-editor-mention:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: -1px;
}

.ui-line-comment-editor-count {
    margin-right: auto;
    color: var(--ui-muted-fg, inherit);
    font-size: 0.85em;
    font-variant-numeric: tabular-nums;
}
.ui-line-comment-editor-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5ch;
}
.ui-line-comment-editor-actions button {
    min-height: var(--ui-control-height, 1.8em);
    padding: 0 var(--ui-control-pad-x, 0.75ch);
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-control-radius, 4px);
    background: var(--ui-button-bg, transparent);
    color: inherit;
    font: inherit;
    cursor: pointer;
}
.ui-line-comment-editor-submit {
    border-color: var(--ui-accent-fg, currentColor);
    color: var(--ui-accent-fg, inherit);
}
.ui-line-comment-editor-actions button[disabled] {
    opacity: var(--ui-disabled-opacity, 0.55);
    cursor: not-allowed;
}
`;

export function installLineCommentEditorStyles(doc?: Document | null): void {
    installStyleSheet(doc, LINE_COMMENT_EDITOR_STYLE_ID, LINE_COMMENT_EDITOR_CSS);
}
