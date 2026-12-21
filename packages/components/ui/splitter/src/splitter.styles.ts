import { installStyleSheet } from '@tsdi/components/ui/common';

export const SPLITTER_STYLE_ID = 'tsdi-splitter-styles';

export const SPLITTER_CSS = `
ui-splitter,
splitter {
    display: inline-flex;
    flex: none;
    min-width: 0;
    min-height: 0;
}

.ui-splitter {
    position: relative;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    outline: none;
    transition: background-color 120ms ease, color 120ms ease;
}

.ui-splitter.is-horizontal {
    width: 0.8ch;
    min-width: 0.8ch;
    min-height: 1.5em;
    cursor: col-resize;
}

.ui-splitter.is-vertical {
    height: 0.8em;
    min-height: 0.8em;
    min-width: 1.5em;
    cursor: row-resize;
}

.ui-splitter-glyph {
    line-height: 1;
    opacity: 0.7;
    pointer-events: none;
}

.ui-splitter:hover,
.ui-splitter.is-dragging,
.ui-splitter:focus-visible {
    color: var(--ui-accent, currentColor);
    background: color-mix(in srgb, currentColor 14%, transparent);
}

.ui-splitter:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: -2px;
}

.ui-splitter.is-disabled {
    opacity: var(--ui-disabled-opacity, 0.55);
    cursor: default;
    pointer-events: none;
}

.ui-splitter.is-collapsed .ui-splitter-glyph {
    opacity: 0.4;
}

html.ui-splitter-dragging-horizontal,
html.ui-splitter-dragging-horizontal * {
    cursor: col-resize !important;
    user-select: none !important;
    -webkit-user-select: none !important;
}

html.ui-splitter-dragging-vertical,
html.ui-splitter-dragging-vertical * {
    cursor: row-resize !important;
    user-select: none !important;
    -webkit-user-select: none !important;
}

@media (prefers-reduced-motion: reduce) {
    .ui-splitter {
        transition: none;
    }
}
`;

export function installSplitterStyles(doc?: Document | null): void {
    installStyleSheet(doc, SPLITTER_STYLE_ID, SPLITTER_CSS);
}
