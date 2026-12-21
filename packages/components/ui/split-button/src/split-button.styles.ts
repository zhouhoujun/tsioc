import { installStyleSheet } from '@tsdi/components/ui/common';

export const SPLIT_BUTTON_STYLE_ID = 'tsdi-split-button-styles';

export const SPLIT_BUTTON_CSS = `
.ui-split-button {
    position: relative;
    display: inline-flex;
    align-items: stretch;
    min-width: 0;
}
.ui-split-button-action,
.ui-split-button-trigger {
    display: inline-flex;
    align-items: center;
    gap: 0.5ch;
    min-height: var(--ui-control-height, 1.8em);
    padding: 0 var(--ui-control-pad-x, 0.75ch);
    border: 1px solid var(--ui-border, currentColor);
    background: var(--ui-button-bg, var(--ui-card-bg, transparent));
    color: var(--ui-button-fg, inherit);
    font: inherit;
    cursor: pointer;
}
.ui-split-button-action {
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
    border-top-left-radius: var(--ui-control-radius, 4px);
    border-bottom-left-radius: var(--ui-control-radius, 4px);
}
.ui-split-button-trigger {
    min-width: var(--ui-control-affix-size, 2em);
    justify-content: center;
    border-left: 0;
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
    border-top-right-radius: var(--ui-control-radius, 4px);
    border-bottom-right-radius: var(--ui-control-radius, 4px);
}
.ui-split-button-action:focus-visible,
.ui-split-button-trigger:focus-visible,
.ui-split-button-item:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: -2px;
}
.ui-split-button-action[disabled],
.ui-split-button-trigger[disabled] { opacity: var(--ui-disabled-opacity, 0.55); cursor: not-allowed; }
.ui-split-button.is-danger .ui-split-button-action,
.ui-split-button.is-danger .ui-split-button-trigger {
    border-color: var(--ui-danger-fg, currentColor);
    color: var(--ui-danger-fg, inherit);
}
.ui-split-button.is-accent .ui-split-button-action,
.ui-split-button.is-accent .ui-split-button-trigger {
    border-color: var(--ui-accent-fg, currentColor);
}
.ui-split-button-menu {
    position: absolute;
    top: 100%;
    right: 0;
    z-index: var(--ui-z-popover, 40);
    display: flex;
    flex-direction: column;
    min-width: 100%;
    padding: 0.25ch;
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-radius, 4px);
    background: var(--ui-overlay-bg, var(--ui-card-bg, var(--ui-bg, Canvas)));
    box-shadow: var(--ui-elevation-2, none);
}
.ui-split-button-item {
    display: flex;
    align-items: center;
    gap: 0.5ch;
    min-height: var(--ui-control-height, 1.8em);
    padding: 0.15ch 0.5ch;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    white-space: nowrap;
}
.ui-split-button-item.is-active { background: var(--ui-selected-bg, transparent); }
.ui-split-button-item[disabled] { opacity: var(--ui-disabled-opacity, 0.55); cursor: default; }
.ui-split-button-caret { line-height: 1; }
`;

export function installSplitButtonStyles(doc?: Document | null): void {
    installStyleSheet(doc, SPLIT_BUTTON_STYLE_ID, SPLIT_BUTTON_CSS);
}
