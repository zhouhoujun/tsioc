import { installStyleSheet } from '@tsdi/components/ui/common';

export const AUTOCOMPLETE_STYLE_ID = 'tsdi-autocomplete-styles';

export const AUTOCOMPLETE_CSS = `
.ui-autocomplete { position: relative; display: inline-flex; flex-direction: column; min-width: 18ch; }
.ui-autocomplete-control {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3em;
    min-height: var(--ui-control-height, 1.8em);
    padding: var(--ui-control-pad-y, 0.15em) var(--ui-control-pad-x, 0.6ch);
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-control-radius, var(--ui-radius, 4px));
    background: var(--ui-field-bg, transparent);
    color: inherit;
}
.ui-autocomplete-control:focus-within { outline: 2px solid var(--ui-focus-ring, currentColor); outline-offset: 1px; }
.ui-autocomplete.is-invalid .ui-autocomplete-control { border-color: var(--ui-danger-fg, #dc2626); }
.ui-autocomplete-input {
    flex: 1 1 8ch;
    min-width: 6ch;
    width: auto;
    padding: 0.1em 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
}
.ui-autocomplete-input:focus-visible { outline: none; }
.ui-autocomplete-panel {
    position: absolute;
    z-index: 23;
    left: 0;
    right: 0;
    top: calc(100% + 2px);
    max-height: 14em;
    overflow-y: auto;
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-radius, 4px);
    background: var(--ui-popover-bg, var(--ui-dialog-bg, var(--ui-card-bg, var(--ui-bg, Canvas))));
}
.ui-autocomplete-option { display: flex; align-items: baseline; gap: 0.5ch; padding: 0.1em 0.6ch; cursor: pointer; color: inherit; }
.ui-autocomplete-option.is-active { background: var(--ui-selected-bg, transparent); color: var(--ui-current-fg, inherit); font-weight: 600; }
.ui-autocomplete-option.is-disabled { opacity: var(--ui-disabled-opacity, 0.55); cursor: not-allowed; }
.ui-autocomplete-description,
.ui-autocomplete-values { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3em; padding: 0; }
.ui-autocomplete-value {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    padding: 0.05em 0.4em;
    border: 1px solid var(--ui-border, #cbd5e1);
    border-radius: 0.8em;
    color: var(--ui-fg, inherit);
}
.ui-autocomplete-value-remove {
    border: 0;
    background: transparent;
    color: var(--ui-muted-fg, inherit);
    cursor: pointer;
    padding: 0;
}
.ui-autocomplete-value-overflow {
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
.ui-autocomplete-value-overflow.is-hidden { display: none; }
.ui-autocomplete-row { display: block; }
.ui-autocomplete-group {
    display: block;
    padding: 0.2em 0.6ch 0.1em;
    color: var(--ui-muted-fg, inherit);
    font-size: 0.85em;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
}
.ui-autocomplete-empty { color: var(--ui-muted-fg, inherit); }
.ui-autocomplete-empty { display: block; padding: 0.1em 0.6ch; }
.ui-autocomplete-loading { color: var(--ui-muted-fg, inherit); }
.ui-autocomplete-loading { display: block; padding: 0.1em 0.6ch; }
.ui-autocomplete-error { color: var(--ui-danger-fg, #dc2626); }
.ui-autocomplete-error { display: block; padding: 0.1em 0.6ch; }
`;

export function installAutocompleteStyles(doc?: Document | null): void {
    installStyleSheet(doc, AUTOCOMPLETE_STYLE_ID, AUTOCOMPLETE_CSS);
}
