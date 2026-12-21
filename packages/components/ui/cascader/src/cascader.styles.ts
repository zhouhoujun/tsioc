import { installStyleSheet } from '@tsdi/components/ui/common';

export const CASCADER_STYLE_ID = 'tsdi-cascader-styles';

export const CASCADER_CSS = `
.ui-cascader { position: relative; display: inline-flex; flex-direction: column; min-width: 16ch; border: 1px solid var(--ui-border, currentColor); border-radius: var(--ui-radius, 4px); background: var(--ui-field-bg, transparent); }
.ui-cascader:focus-visible { outline: 2px solid var(--ui-focus-ring, currentColor); outline-offset: 1px; }
.ui-cascader.is-invalid { border-color: var(--ui-danger-fg, #dc2626); }
.ui-cascader-trigger { display: flex; align-items: center; justify-content: space-between; gap: 1ch; padding: 0.15em 0.6ch; cursor: pointer; }
.ui-cascader-values { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3em; min-width: 0; }
.ui-cascader-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    max-width: 24ch;
    padding: 0.05em 0.4em;
    border: 1px solid var(--ui-border, #cbd5e1);
    border-radius: 0.8em;
    color: inherit;
}
.ui-cascader-chip-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ui-cascader-chip-remove {
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--ui-muted-fg, inherit);
    cursor: pointer;
}
.ui-cascader-chip-overflow {
    display: inline-flex;
    align-items: center;
    padding: 0.05em 0.4em;
    border: 1px dashed var(--ui-border, #cbd5e1);
    border-radius: 0.8em;
    background: transparent;
    color: var(--ui-muted-fg, inherit);
    cursor: pointer;
    font: inherit;
}
.ui-cascader-chip-overflow.is-hidden { display: none; }
.ui-cascader-value.is-placeholder,
.ui-cascader-caret { color: var(--ui-muted-fg, inherit); }
.ui-cascader-panel {
    position: absolute;
    z-index: 24;
    left: 0;
    top: calc(100% + 2px);
    display: flex;
    max-height: 16em;
    overflow-y: auto;
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-radius, 4px);
    background: var(--ui-popover-bg, var(--ui-dialog-bg, var(--ui-card-bg, var(--ui-bg, Canvas))));
}
.ui-cascader-column { display: flex; flex-direction: column; min-width: 12ch; border-inline-end: 1px solid var(--ui-border, currentColor); }
.ui-cascader-column:last-child { border-inline-end: 0; }
.ui-cascader-column-title { padding: 0.1em 0.6ch; color: var(--ui-muted-fg, inherit); font-weight: 600; }
.ui-cascader-option { display: flex; align-items: center; justify-content: space-between; gap: 1ch; padding: 0.1em 0.6ch; cursor: pointer; color: inherit; }
.ui-cascader-option.is-active { background: var(--ui-selected-bg, transparent); color: var(--ui-current-fg, inherit); font-weight: 600; }
.ui-cascader-option.is-disabled { opacity: var(--ui-disabled-opacity, 0.55); cursor: not-allowed; }
.ui-cascader-option-caret { color: var(--ui-muted-fg, inherit); }
`;

export function installCascaderStyles(doc?: Document | null): void {
    installStyleSheet(doc, CASCADER_STYLE_ID, CASCADER_CSS);
}
