import { installStyleSheet } from '@tsdi/components/ui/common';

export const TEXT_SHIMMER_STYLE_ID = 'tsdi-text-shimmer-styles';

export const TEXT_SHIMMER_CSS = `
.ui-text-shimmer { display: inline; }
.ui-text-shimmer[data-active="true"] {
    background-image: linear-gradient(
        90deg,
        var(--ui-muted-fg, currentColor) 0%,
        var(--ui-current-fg, inherit) 50%,
        var(--ui-muted-fg, currentColor) 100%
    );
    background-size: 200% 100%;
    background-position: var(--ui-text-shimmer-position, 0%) 0;
}
@supports ((-webkit-background-clip: text) or (background-clip: text)) {
    .ui-text-shimmer[data-active="true"] {
        -webkit-background-clip: text;
        background-clip: text;
        color: transparent;
    }
}
`;

export function installTextShimmerStyles(doc?: Document | null): void {
    installStyleSheet(doc, TEXT_SHIMMER_STYLE_ID, TEXT_SHIMMER_CSS);
}
