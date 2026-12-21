import { installStyleSheet } from '@tsdi/components/ui/common';

export const TAB_STATE_INDICATOR_STYLE_ID = 'tsdi-tab-state-indicator-styles';

export const TAB_STATE_INDICATOR_CSS = `
.ui-tab-state-indicator {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1ch;
    font-family: var(--ui-mono-font, monospace);
    line-height: 1;
}
.ui-tab-state-indicator.is-idle { color: var(--ui-muted-fg, inherit); }
.ui-tab-state-indicator.is-running { color: var(--ui-accent-fg, inherit); }
.ui-tab-state-indicator.is-unread { color: var(--ui-accent-fg, inherit); }
.ui-tab-state-indicator.is-blocked { color: var(--ui-warning-fg, inherit); }
.ui-tab-state-indicator.is-error { color: var(--ui-danger-fg, inherit); }
.ui-tab-state-indicator.is-done { color: var(--ui-success-fg, inherit); }
.ui-tab-state-indicator[data-reduced="true"] { opacity: var(--ui-disabled-opacity, 0.7); }
`;

export function installTabStateIndicatorStyles(doc?: Document | null): void {
    installStyleSheet(doc, TAB_STATE_INDICATOR_STYLE_ID, TAB_STATE_INDICATOR_CSS);
}
