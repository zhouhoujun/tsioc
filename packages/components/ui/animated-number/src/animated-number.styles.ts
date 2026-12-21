import { installStyleSheet } from '@tsdi/components/ui/common';

export const ANIMATED_NUMBER_STYLE_ID = 'tsdi-animated-number-styles';

export const ANIMATED_NUMBER_CSS = `
.ui-animated-number {
    display: inline-block;
    font-variant-numeric: tabular-nums;
    min-width: 1ch;
}
`;

export function installAnimatedNumberStyles(doc?: Document | null): void {
    installStyleSheet(doc, ANIMATED_NUMBER_STYLE_ID, ANIMATED_NUMBER_CSS);
}
