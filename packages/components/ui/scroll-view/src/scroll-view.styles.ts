import { installStyleSheet } from '@tsdi/components/ui/common';

export const SCROLL_VIEW_STYLE_ID = 'tsdi-scroll-view-styles';

export const SCROLL_VIEW_CSS = `
.ui-scroll-view {
    min-width: 0;
    min-height: 0;
    scrollbar-width: thin;
    scrollbar-color: transparent transparent;
}
.ui-scroll-view:hover,
.ui-scroll-view:focus-within { scrollbar-color: var(--ui-border, currentColor) transparent; }
.ui-scroll-view:focus-visible { outline: 2px solid var(--ui-focus-ring, currentColor); outline-offset: -2px; }
.ui-scroll-view-body { min-width: 0; min-height: 0; }
.ui-scroll-view[data-fade="true"] {
    mask-image: linear-gradient(to bottom, transparent 0, var(--ui-scroll-view-mask, #000) 8px, var(--ui-scroll-view-mask, #000) calc(100% - 8px), transparent 100%);
}
.ui-scroll-view[data-orientation="horizontal"][data-fade="true"],
.ui-scroll-view[data-orientation="both"][data-fade="true"] {
    mask-image: linear-gradient(to right, transparent 0, var(--ui-scroll-view-mask, #000) 8px, var(--ui-scroll-view-mask, #000) calc(100% - 8px), transparent 100%);
}
`;

export function installScrollViewStyles(doc?: Document | null): void {
    installStyleSheet(doc, SCROLL_VIEW_STYLE_ID, SCROLL_VIEW_CSS);
}
