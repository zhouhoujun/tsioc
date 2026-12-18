import { installStyleSheet } from '../../src/styles';

export const RESIZE_HANDLE_STYLE_ID = 'tsdi-resize-handle-styles';

export const RESIZE_HANDLE_CSS = `
.ui-resize-handle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    color: var(--ui-muted-fg, inherit);
    touch-action: none;
    user-select: none;
    cursor: col-resize;
}
.ui-resize-handle.is-horizontal { width: 0.8ch; min-height: 1.5em; }
.ui-resize-handle.is-vertical { height: 0.8em; min-width: 1.5em; cursor: row-resize; }
.ui-resize-handle-glyph { line-height: 1; opacity: 0.7; }
.ui-resize-handle:hover,
.ui-resize-handle:focus-visible {
    color: var(--ui-focus-ring, currentColor);
    background: var(--ui-hover-bg, transparent);
    outline: none;
}
.ui-resize-handle:focus-visible { outline: 2px solid var(--ui-focus-ring, currentColor); outline-offset: -2px; }
.ui-resize-handle.is-disabled { opacity: var(--ui-disabled-opacity, 0.55); cursor: default; }
html.ui-resize-dragging-horizontal,
html.ui-resize-dragging-horizontal * { cursor: col-resize !important; user-select: none !important; }
html.ui-resize-dragging-vertical,
html.ui-resize-dragging-vertical * { cursor: row-resize !important; user-select: none !important; }
`;

export function installResizeHandleStyles(doc?: Document | null): void {
    installStyleSheet(doc, RESIZE_HANDLE_STYLE_ID, RESIZE_HANDLE_CSS);
}
