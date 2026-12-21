import { installStyleSheet } from '@tsdi/components/ui/common';

export const SELECT_TRIGGER_STYLE_ID = 'tsdi-select-trigger-styles';

export const SELECT_TRIGGER_CSS = `
.ui-select-trigger {
    display: inline-flex;
    align-items: center;
    gap: 0.5ch;
    min-width: 0;
    min-height: var(--ui-control-height, 1.8em);
    padding: var(--ui-control-pad-y, 0.1em) var(--ui-control-pad-x, 0.6ch);
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-control-radius, var(--ui-radius, var(--ui-radius-md, 4px)));
    background: var(--ui-select-bg, transparent);
    color: inherit;
    cursor: pointer;
}
.ui-select-trigger.is-open { border-color: var(--ui-tone-border, currentColor); }
.ui-select-trigger.is-disabled { opacity: var(--ui-disabled-opacity, 0.55); cursor: not-allowed; }
.ui-select-trigger.is-invalid { border-color: var(--ui-danger-fg, #dc2626); }
.ui-select-values {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3ch;
    min-width: 0;
}
.ui-select-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.3ch;
    max-width: 20ch;
    padding: 0.05em 0.4ch;
    border: 1px solid var(--ui-border, #cbd5e1);
    border-radius: 0.8em;
    color: inherit;
}
.ui-select-chip-remove,
.ui-select-chip-overflow {
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--ui-muted-fg, inherit);
    cursor: pointer;
    font: inherit;
}
.ui-select-chip-overflow {
    padding: 0.05em 0.4ch;
    border: 1px dashed var(--ui-border, #cbd5e1);
    border-radius: 0.8em;
}
.ui-select-chip-overflow.is-hidden { display: none; }
.ui-select-chip-remove:focus-visible,
.ui-select-chip-overflow:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: 1px;
}
.ui-select-value {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.ui-select-clear {
    flex: none;
    border: 0;
    background: transparent;
    color: var(--ui-muted-fg, inherit);
    cursor: pointer;
    font: inherit;
    padding: 0 0.15ch;
}
.ui-select-arrow { flex: none; color: var(--ui-muted-fg, inherit); }
`;

export function installSelectTriggerStyles(doc?: Document | null): void {
    installStyleSheet(doc, SELECT_TRIGGER_STYLE_ID, SELECT_TRIGGER_CSS);
}
