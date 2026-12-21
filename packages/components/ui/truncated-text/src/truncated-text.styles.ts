import { installStyleSheet } from '@tsdi/components/ui/common';

export const TRUNCATED_TEXT_STYLE_ID = 'tsdi-truncated-text-styles';

export const TRUNCATED_TEXT_CSS = `
.ui-truncated-text {
    display: inline-block;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: bottom;
}
`;

export function installTruncatedTextStyles(doc?: Document | null): void {
    installStyleSheet(doc, TRUNCATED_TEXT_STYLE_ID, TRUNCATED_TEXT_CSS);
}
