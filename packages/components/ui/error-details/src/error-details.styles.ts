import { installStyleSheet } from '@tsdi/components/ui/common';

export const ERROR_DETAILS_STYLE_ID = 'tsdi-error-details-styles';

export const ERROR_DETAILS_CSS = `
.ui-error-details { border-color: var(--ui-danger-fg, currentColor); }
.ui-error-details-body { display: flex; flex-direction: column; gap: 0.35ch; min-width: 0; }
.ui-error-details-message { margin: 0; color: var(--ui-danger-fg, inherit); overflow-wrap: anywhere; }
.ui-error-details-stack {
    margin: 0;
    padding: 0.35em 0.5ch;
    max-height: 16em;
    overflow: auto;
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-radius, 4px);
    background: var(--ui-input-bg, transparent);
    color: var(--ui-muted-fg, inherit);
    font-family: var(--ui-mono-font, monospace);
    font-size: 0.85em;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}
.ui-error-details-copy {
    align-self: flex-start;
    min-height: var(--ui-control-height, 1.8em);
    padding: 0 var(--ui-control-pad-x, 0.75ch);
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-control-radius, 4px);
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
}
.ui-error-details-copy:focus-visible { outline: 2px solid var(--ui-focus-ring, currentColor); outline-offset: -1px; }
`;

export function installErrorDetailsStyles(doc?: Document | null): void {
    installStyleSheet(doc, ERROR_DETAILS_STYLE_ID, ERROR_DETAILS_CSS);
}
