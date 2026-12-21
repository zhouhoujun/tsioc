import { installStyleSheet } from '@tsdi/components/ui/common';

export const SEARCH_LIST_STYLE_ID = 'tsdi-search-list-styles';

export const SEARCH_LIST_CSS = `
.ui-search-list { display: flex; flex-direction: column; gap: 0.25ch; min-width: 0; }
.ui-search-list-input {
    border: 1px solid var(--ui-border, currentColor);
    background: var(--ui-input-bg, transparent);
    color: inherit;
    font: inherit;
    padding: 0.2ch 0.5ch;
    min-width: 0;
}
.ui-search-list-status { display: flex; align-items: center; gap: 0.75ch; min-height: 1.2em; }
.ui-search-list-loading { color: var(--ui-muted-fg, inherit); font-size: 0.85em; }
.ui-search-list-error { color: var(--ui-danger-fg, #cf9893); font-size: 0.85em; }
.ui-search-list-retry {
    border: 1px solid var(--ui-border, currentColor);
    background: transparent;
    color: inherit;
    font: inherit;
    padding: 0 0.5ch;
    cursor: pointer;
}
.ui-search-list-body {
    display: flex; flex-direction: column; min-width: 0; position: relative;
    max-height: var(--ui-search-list-max-height, none); overflow-y: auto;
    background: var(--ui-overlay-bg, var(--ui-card-bg, var(--ui-bg, Canvas)));
    mask-image: linear-gradient(to bottom,
        color-mix(in srgb, currentColor calc(var(--ui-search-list-fade-top, 1) * 100%), transparent) 0,
        currentColor 16px,
        currentColor calc(100% - 16px),
        color-mix(in srgb, currentColor calc(var(--ui-search-list-fade-bottom, 1) * 100%), transparent) 100%);
}
.ui-search-list-body .ui-search-list-group-title { position: sticky; top: 0; z-index: 1; background: var(--ui-overlay-bg, var(--ui-card-bg, var(--ui-bg, Canvas))); }
.ui-search-list-row { min-width: 0; }
.ui-search-list-group-title {
    padding: 0.25ch 0.5ch;
    color: var(--ui-muted-fg, inherit);
    font-size: 0.85em;
    text-transform: uppercase;
}
.ui-search-list-option {
    display: flex;
    align-items: center;
    gap: 0.75ch;
    padding: 0.15ch 0.5ch;
    cursor: pointer;
}
.ui-search-list-option.is-active {
    background: var(--ui-selected-bg, #7f7f7f2e);
    color: var(--ui-selected-fg, inherit);
    font-weight: bold;
}
.ui-search-list-option.is-disabled { opacity: 0.5; cursor: default; }
.ui-search-list-empty { padding: 0.5ch; color: var(--ui-muted-fg, inherit); }
.ui-search-list-footer {
    padding: 0.3ch 0.5ch;
    border-top: 1px solid var(--ui-border, currentColor);
    color: var(--ui-muted-fg, inherit);
    font-size: 0.85em;
}
.ui-search-list.is-popover { position: relative; }
.ui-search-list.is-popover .ui-search-list-body {
    position: absolute;
    top: 100%;
    right: 0;
    left: 0;
    z-index: var(--ui-z-popover, 40);
    border: 1px solid var(--ui-border, currentColor);
    border-radius: var(--ui-radius, 4px);
    box-shadow: var(--ui-elevation-2, none);
}
`;

export function installSearchListStyles(doc?: Document | null): void {
    installStyleSheet(doc, SEARCH_LIST_STYLE_ID, SEARCH_LIST_CSS);
}
