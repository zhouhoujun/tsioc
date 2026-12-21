import { installStyleSheet } from '@tsdi/components/ui/common';

export const DIFF_CHANGES_STYLE_ID = 'tsdi-diff-changes-styles';

export const DIFF_CHANGES_CSS = `
.ui-diff-changes {
    display: inline-flex;
    align-items: baseline;
    gap: 0.5ch;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}
.ui-diff-changes[data-visible="false"],
.ui-diff-changes:empty { display: none; }
.ui-diff-changes-additions { color: var(--ui-success-fg, #3fb950); }
.ui-diff-changes-deletions { color: var(--ui-danger-fg, #f85149); }
.ui-diff-changes-additions[data-empty="true"],
.ui-diff-changes-deletions[data-empty="true"] { display: none; }
.ui-diff-changes[data-appearance="standard"] {
    padding: 0 0.5ch;
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-radius, 4px);
    background: var(--ui-card-bg, transparent);
}
.ui-diff-changes[data-appearance="standard"] .ui-diff-changes-additions,
.ui-diff-changes[data-appearance="standard"] .ui-diff-changes-deletions { font-weight: 600; }
`;

export function installDiffChangesStyles(doc?: Document | null): void {
    installStyleSheet(doc, DIFF_CHANGES_STYLE_ID, DIFF_CHANGES_CSS);
}
