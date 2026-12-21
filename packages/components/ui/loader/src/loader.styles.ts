import { installStyleSheet } from '@tsdi/components/ui/common';

export const LOADER_STYLE_ID = 'tsdi-loader-styles';

export const LOADER_CSS = `
.ui-loader {
    display: inline-flex;
    align-items: center;
    gap: 0.5ch;
    min-width: 0;
    min-height: var(--ui-control-height, 1.8em);
    vertical-align: middle;
}
.ui-loader-ring {
    flex: none;
    width: var(--ui-loader-size, 1em);
    height: var(--ui-loader-size, 1em);
    border: var(--ui-loader-stroke, 2px) solid var(--ui-border, currentColor);
    border-top-color: var(--ui-tone-bg, var(--ui-accent-fg, currentColor));
    border-radius: 50%;
    transform: rotate(calc(var(--ui-loader-angle, 0) * 1deg));
}
.ui-loader.is-sm { --ui-loader-size: 0.85em; --ui-loader-stroke: 1px; }
.ui-loader.is-md { --ui-loader-size: 1em; }
.ui-loader.is-lg { --ui-loader-size: 1.35em; --ui-loader-stroke: 2px; }
.ui-loader.is-success .ui-loader-ring { border-top-color: var(--ui-success-fg, currentColor); }
.ui-loader.is-warning .ui-loader-ring { border-top-color: var(--ui-warning-fg, currentColor); }
.ui-loader.is-danger .ui-loader-ring,
.ui-loader.is-error .ui-loader-ring { border-top-color: var(--ui-danger-fg, currentColor); }
.ui-loader.is-muted .ui-loader-ring { border-top-color: var(--ui-muted-fg, currentColor); }
.ui-loader-glyph {
    display: none;
    color: var(--ui-tone-bg, var(--ui-accent-fg, inherit));
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.ui-loader-label { color: var(--ui-muted-fg, inherit); }
.ui-loader[data-reduced="true"] .ui-loader-ring { transform: none; }
`;

export function installLoaderStyles(doc?: Document | null): void {
    installStyleSheet(doc, LOADER_STYLE_ID, LOADER_CSS);
}
