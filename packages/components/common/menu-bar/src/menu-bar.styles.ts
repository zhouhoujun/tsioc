import { installStyleSheet } from '../../src/styles';

/**
 * Default skin for the generic menu bar. Hosts can install this stylesheet and
 * override the `--menu-bar-*` variables from their theme.
 */
export const MENU_BAR_STYLE_ID = 'tsdi-menu-bar-styles';

export const MENU_BAR_CSS = `
menu-bar {
    display: inline-block;
    position: relative;
}

.menu-bar {
    position: relative;
    display: inline-flex;
    align-items: center;
}

.menu-bar-trigger {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 9px;
    border: 1px solid var(--menu-bar-border, #cbd5e1);
    border-radius: 6px;
    background: var(--menu-bar-surface, #ffffff);
    color: var(--menu-bar-text, #334155);
    font-size: 12px;
    line-height: 1.2;
    cursor: pointer;
}

.menu-bar-trigger:hover:not(:disabled),
.menu-bar[data-open="true"] .menu-bar-trigger {
    background: var(--menu-bar-hover, #f1f5f9);
}

.menu-bar-trigger:active:not(:disabled) {
    background: var(--menu-bar-active, var(--menu-bar-hover, #e2e8f0));
}

.menu-bar-trigger:disabled {
    opacity: 0.45;
    cursor: not-allowed;
}

.menu-bar-glyph {
    font-size: 13px;
    line-height: 1;
}

.menu-bar-caret {
    color: var(--menu-bar-muted, #64748b);
    font-size: 9px;
    line-height: 1;
}

.menu-bar-popup {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 60;
    min-width: 220px;
    max-width: min(340px, calc(100vw - 24px));
    /* Fallback only: the component sets an inline budget measured from the
       trigger, so the menu never scrolls before it reaches the viewport edge. */
    max-height: calc(100vh - 24px);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 1px;
    background: var(--menu-bar-surface, #ffffff);
    border: 1px solid var(--menu-bar-border, #cbd5e1);
    border-radius: 10px;
    box-shadow: 0 18px 42px var(--menu-bar-shadow, #0f172a2e);
}

.menu-bar-align-left .menu-bar-popup {
    left: 0;
    right: auto;
}

.menu-bar-popup[hidden] {
    display: none !important;
}

.menu-bar-entry {
    display: flex;
    flex-direction: column;
    min-width: 0;
}

.menu-bar-entry.has-submenu {
    position: relative;
}

.menu-bar-submenu {
    position: absolute;
    top: -6px;
    left: calc(100% + 2px);
    z-index: 61;
    display: none;
    flex-direction: column;
    gap: 1px;
    min-width: 180px;
    max-width: min(280px, calc(100vw - 24px));
    max-height: calc(100vh - 24px);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 6px;
    background: var(--menu-bar-surface, #ffffff);
    border: 1px solid var(--menu-bar-border, #cbd5e1);
    border-radius: 10px;
    box-shadow: 0 18px 42px var(--menu-bar-shadow, #0f172a2e);
}

.menu-bar-align-right .menu-bar-submenu {
    left: auto;
    right: calc(100% + 2px);
}

.menu-bar-submenu.is-open {
    display: flex;
}

.menu-bar-item-caret {
    flex: 0 0 auto;
    color: var(--menu-bar-muted, #64748b);
    font-size: 10px;
    line-height: 1;
}

.menu-bar-group-title {
    padding: 5px 9px 3px;
    color: var(--menu-bar-muted, #64748b);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
}

.menu-bar-separator {
    height: 1px;
    margin: 4px 2px;
    background: var(--menu-bar-separator, #e2e8f0);
}

.menu-bar-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: var(--ui-control-height, 1.8em);
    padding: var(--ui-density-menu-item-pad-y, 7px) var(--ui-density-menu-item-pad-x, 9px);
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--menu-bar-text, #334155);
    font-size: 12px;
    line-height: 1.3;
    text-align: left;
    cursor: pointer;
}

.menu-bar-item:hover:not(:disabled) {
    background: var(--menu-bar-hover, #f1f5f9);
}

.menu-bar-item:disabled {
    opacity: 0.45;
    cursor: not-allowed;
}

.menu-bar-item.is-danger {
    color: var(--menu-bar-danger, #dc2626);
}

.menu-bar-item.is-checked {
    color: var(--menu-bar-accent, #2563eb);
}

.menu-bar-item-icon {
    flex: 0 0 16px;
    width: 16px;
    text-align: center;
}

.menu-bar-item-label {
    flex: 1 1 auto;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.menu-bar-item-shortcut {
    flex: 0 0 auto;
    color: var(--menu-bar-muted, #64748b);
    font-size: 10px;
}

.menu-bar-item-check {
    flex: 0 0 auto;
    color: var(--menu-bar-accent, #2563eb);
}
`;

export function installMenuBarStyles(doc?: Document | null): void {
    installStyleSheet(doc, MENU_BAR_STYLE_ID, MENU_BAR_CSS);
}
