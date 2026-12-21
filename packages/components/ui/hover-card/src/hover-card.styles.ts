import { installStyleSheet } from '@tsdi/components/ui/common';

export const HOVER_CARD_STYLE_ID = 'tsdi-hover-card-styles';

export const HOVER_CARD_CSS = `
.ui-hover-card { position: relative; display: inline-flex; align-items: center; min-width: 0; }
.ui-hover-card:focus-visible { outline: 2px solid var(--ui-focus-ring, currentColor); outline-offset: 2px; }
.ui-hover-card-content {
    position: absolute;
    z-index: var(--ui-z-popover, 40);
    display: block;
    max-width: min(40ch, var(--ui-overlay-max-width, calc(100vw - 16px)));
    max-height: var(--ui-overlay-max-height, calc(100vh - 16px));
    overflow-y: auto;
    overscroll-behavior: contain;
    min-width: min(12ch, 100%);
    padding: 0.5em 0.6ch;
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-card-radius, var(--ui-radius, 4px));
    background: var(--ui-overlay-bg, var(--ui-card-bg, var(--ui-bg, Canvas)));
    box-shadow: var(--ui-elevation-2, none);
    white-space: normal;
}
.ui-hover-card-content.is-hidden,
.ui-hover-card-content[hidden] { display: none; }
.ui-hover-card-content.is-top { bottom: 100%; left: 0; margin-bottom: 4px; }
.ui-hover-card-content.is-bottom { top: 100%; left: 0; margin-top: 4px; }
.ui-hover-card-content.is-left { right: 100%; top: 0; margin-right: 4px; }
.ui-hover-card-content.is-right { left: 100%; top: 0; margin-left: 4px; }
`;

export function installHoverCardStyles(doc?: Document | null): void {
    installStyleSheet(doc, HOVER_CARD_STYLE_ID, HOVER_CARD_CSS);
}
