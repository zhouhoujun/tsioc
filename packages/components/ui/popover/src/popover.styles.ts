import { installStyleSheet } from '@tsdi/components/ui/common';

export const POPOVER_STYLE_ID = 'tsdi-popover-styles';

export const POPOVER_CSS = `
.ui-popover { position: relative; display: inline-flex; align-items: center; min-width: 0; }
.ui-popover-popup {
    position: absolute;
    z-index: 21;
    min-width: min(12ch, 100%);
    max-width: min(48ch, var(--ui-overlay-max-width, calc(100vw - 16px)));
    max-height: var(--ui-overlay-max-height, calc(100vh - 16px));
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0.35em 0.6ch;
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-radius, 4px);
    background: var(--ui-popover-bg, var(--ui-dialog-bg, var(--ui-card-bg, var(--ui-bg, Canvas))));
    color: var(--ui-popover-fg, inherit);
    box-shadow: 0 4px 14px var(--ui-shadow, #00000033);
}
.ui-popover-popup.is-top { bottom: calc(100% + 4px); left: var(--ui-overlay-shift-x, 0px); }
.ui-popover-popup.is-bottom { top: calc(100% + 4px); left: var(--ui-overlay-shift-x, 0px); }
.ui-popover-popup.is-left { right: calc(100% + 4px); top: var(--ui-overlay-shift-y, 0px); }
.ui-popover-popup.is-right { left: calc(100% + 4px); top: var(--ui-overlay-shift-y, 0px); }
.ui-popover-header { display: flex; align-items: center; gap: 1ch; }
.ui-popover-title { font-weight: 600; flex: 1 1 auto; min-width: 0; }
.ui-popover-close { color: var(--ui-muted-fg, inherit); flex: 0 0 auto; }
.ui-popover-close:hover { color: var(--ui-current-fg, inherit); }
.ui-popover-line { color: var(--ui-muted-fg, inherit); white-space: pre-wrap; overflow-wrap: anywhere; }
`;

export function installPopoverStyles(doc?: Document | null): void {
    installStyleSheet(doc, POPOVER_STYLE_ID, POPOVER_CSS);
}
