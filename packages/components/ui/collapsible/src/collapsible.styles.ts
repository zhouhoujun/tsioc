import { installStyleSheet } from '@tsdi/components/ui/common';

export const COLLAPSIBLE_STYLE_ID = 'tsdi-collapsible-styles';

export const COLLAPSIBLE_CSS = `
.ui-collapsible {
    display: flex;
    flex-direction: column;
    min-width: 0;
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-card-radius, var(--ui-radius, 4px));
    background: var(--ui-card-bg, transparent);
}
.ui-collapsible-header {
    display: flex;
    align-items: center;
    gap: 0.5ch;
    width: 100%;
    min-height: var(--ui-control-height, 1.8em);
    padding: 0.25em 0.6ch;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
}
.ui-collapsible-header:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: -2px;
}
.ui-collapsible-caret { color: var(--ui-muted-fg, inherit); }
.ui-collapsible-title { min-width: 0; }
.ui-collapsible-hint { margin-left: auto; color: var(--ui-muted-fg, inherit); font-size: 0.85em; }
.ui-collapsible-content {
    padding: 0.25em 0.6ch 0.5em;
    border-top: 1px solid var(--ui-border, currentColor);
    min-width: 0;
}
.ui-collapsible.is-disabled { opacity: var(--ui-disabled-opacity, 0.55); }
.ui-collapsible.is-disabled .ui-collapsible-header { cursor: not-allowed; }
`;

export function installCollapsibleStyles(doc?: Document | null): void {
    installStyleSheet(doc, COLLAPSIBLE_STYLE_ID, COLLAPSIBLE_CSS);
}
