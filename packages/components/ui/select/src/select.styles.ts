import { installStyleSheet } from '@tsdi/components/ui/common';

export const SELECT_STYLE_ID = 'tsdi-select-styles';

export const SELECT_CSS = `
.select-list.is-disabled { opacity: var(--ui-disabled-opacity, 0.55); }
.select-list.is-invalid .select-shell { border-color: var(--ui-danger-fg, #dc2626); }
.select-list {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    color: var(--ui-fg, inherit);
    background: var(--ui-popover-bg, var(--ui-dialog-bg, var(--ui-card-bg, var(--ui-bg, Canvas))));
    isolation: isolate;
}
.select-shell {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.35em;
    min-width: 0;
    padding: var(--ui-density-pad-y, 0.15em) var(--ui-density-pad-x, 0.75ch);
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-radius, 4px);
    background: inherit;
}
.select-suggestions {
    border-left: 1px solid var(--ui-border, currentColor);
    border-right: 1px solid var(--ui-border, currentColor);
}
.select-list .select-core { display: none; }
.select-title {
    display: block;
    color: var(--ui-fg, inherit);
    font-weight: 600;
}
.select-meta,
.select-hint,
.select-loading,
.select-empty {
    display: block;
    color: var(--ui-muted-fg, inherit);
    font-size: 0.9em;
}
.select-error {
    display: block;
    color: var(--ui-danger-fg, #dc2626);
    font-size: 0.9em;
}
.select-values {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3em;
    min-width: 0;
}
.select-value {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    max-width: 24ch;
    padding: 0.05em 0.45em;
    border: 1px solid var(--ui-border, #cbd5e1);
    border-radius: 0.8em;
    color: var(--ui-fg, inherit);
}
.select-overflow.is-hidden,
.select-loading.is-hidden,
.select-error.is-hidden,
.select-empty.is-hidden,
.select-retry.is-hidden { display: none; }
.select-overflow {
    display: inline-flex;
    align-items: center;
    padding: 0.05em 0.45em;
    border: 1px dashed var(--ui-border, #cbd5e1);
    border-radius: 0.8em;
    color: var(--ui-muted-fg, inherit);
    cursor: pointer;
    font: inherit;
}
.select-retry {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    padding: 0.05em 0.5ch;
    border: 1px solid var(--ui-border, #cbd5e1);
    border-radius: var(--ui-radius, 4px);
    color: var(--ui-muted-fg, inherit);
    cursor: pointer;
    font: inherit;
}
.select-retry.is-hidden { display: none; }
.select-retry:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: 1px;
}
.select-value-remove,
.select-clear {
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--ui-muted-fg, inherit);
    cursor: pointer;
    font: inherit;
}
.select-value-remove:focus-visible,
.select-clear:focus-visible,
.select-overflow:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: 1px;
}
.select-search {
    width: 100%;
    box-sizing: border-box;
    padding: 0.2em 0.6ch;
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-radius, 4px);
    background: var(--ui-field-bg, transparent);
    color: inherit;
    font: inherit;
}
.select-search:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: 1px;
}
.select-rows {
    display: flex;
    flex-direction: column;
    gap: 0.1em;
    min-width: 0;
    max-height: min(16em, var(--ui-overlay-max-height, 60vh));
    overflow-y: auto;
    overscroll-behavior: contain;
    background: inherit;
}
.select-row { display: flex; flex-direction: column; min-width: 0; }
.select-group {
    display: block;
    padding: 0.25em 0.6ch 0.1em;
    color: var(--ui-muted-fg, inherit);
    font-size: 0.85em;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
}
.select-option {
    display: flex;
    align-items: baseline;
    gap: 0.8ch;
    padding: 0.15em 0.6ch;
    border-radius: var(--ui-radius-sm, 4px);
    color: inherit;
    cursor: pointer;
}
.select-option:hover { background: var(--ui-hover-bg, transparent); }
.select-option.is-selected {
    background: var(--ui-selected-bg, transparent);
    color: var(--ui-current-fg, inherit);
    font-weight: 600;
}
.select-option.is-disabled {
    opacity: var(--ui-disabled-opacity, 0.55);
    cursor: not-allowed;
}
.select-option-label { min-width: 0; overflow-wrap: anywhere; }
.select-option-description {
    min-width: 0;
    color: var(--ui-muted-fg, inherit);
    font-size: 0.9em;
    overflow-wrap: anywhere;
}
.select-detail {
    display: block;
    padding: 0.35em 0.6ch 0;
    border-top: 1px solid var(--ui-border, currentColor);
    color: var(--ui-fg, inherit);
    white-space: pre-wrap;
}
.select-list .dialog-close {
    position: absolute;
    top: 0.2em;
    right: 0.6ch;
    color: var(--ui-muted-fg, inherit);
    cursor: pointer;
}
.select-list .dialog-close:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: 1px;
}
`;

export function installSelectStyles(doc?: Document | null): void {
    installStyleSheet(doc, SELECT_STYLE_ID, SELECT_CSS);
}
