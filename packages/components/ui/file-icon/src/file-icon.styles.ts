import { installStyleSheet } from '@tsdi/components/ui/common';

export const FILE_ICON_STYLE_ID = 'tsdi-file-icon-styles';

export const FILE_ICON_CSS = `
.ui-file-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 2ch;
    font-family: var(--ui-mono-font, monospace);
    font-size: 0.8em;
    font-weight: 600;
    line-height: 1;
    color: var(--ui-muted-fg, inherit);
    white-space: pre;
}
.ui-file-icon.is-md { font-size: 0.9em; }
.ui-file-icon.is-lg { font-size: 1em; }
.ui-file-icon.is-directory { color: var(--ui-accent-fg, inherit); }
.ui-file-icon.is-typescript { color: var(--ui-link-fg, var(--ui-accent-fg, inherit)); }
.ui-file-icon.is-javascript { color: var(--ui-warning-fg, inherit); }
.ui-file-icon.is-json { color: var(--ui-success-fg, inherit); }
.ui-file-icon.is-markdown { color: var(--ui-link-fg, var(--ui-accent-fg, inherit)); }
.ui-file-icon.is-html { color: var(--ui-warning-fg, inherit); }
.ui-file-icon.is-style { color: var(--ui-link-fg, var(--ui-accent-fg, inherit)); }
.ui-file-icon.is-image { color: var(--ui-success-fg, inherit); }
.ui-file-icon.is-lock { color: var(--ui-muted-fg, inherit); }
`;

export function installFileIconStyles(doc?: Document | null): void {
    installStyleSheet(doc, FILE_ICON_STYLE_ID, FILE_ICON_CSS);
}
