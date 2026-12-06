import { installStyleSheet } from '../../src/styles';

export const CONTEXT_MENU_STYLE_ID = 'tsdi-context-menu-styles';

export const CONTEXT_MENU_CSS = `
.ui-context-menu {
    display: flex;
    flex-direction: column;
    min-width: 12ch;
    max-width: 48ch;
    padding: 0.25ch;
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-radius, 4px);
    background: var(--ui-overlay-bg, var(--ui-card-bg, var(--ui-bg, Canvas)));
    color: var(--ui-card-fg, inherit);
    box-shadow: var(--ui-elevation-2, none);
    z-index: var(--ui-z-popover, 40);
}
.ui-context-menu:focus-visible { outline: none; }
.ui-context-menu-item {
    display: flex;
    align-items: center;
    min-height: var(--ui-control-height, 1.8em);
    padding: 0.15ch 0.6ch;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
}
.ui-context-menu-item.is-active { background: var(--ui-selected-bg, transparent); }
.ui-context-menu-item.is-danger { color: var(--ui-danger-fg, inherit); }
.ui-context-menu-item[disabled] { opacity: var(--ui-disabled-opacity, 0.55); cursor: default; }
.ui-context-menu-item:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: -1px;
}
`;

export function installContextMenuStyles(doc?: Document | null): void {
    installStyleSheet(doc, CONTEXT_MENU_STYLE_ID, CONTEXT_MENU_CSS);
}
