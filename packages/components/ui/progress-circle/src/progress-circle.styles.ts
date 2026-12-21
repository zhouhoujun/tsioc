import { installStyleSheet } from '@tsdi/components/ui/common';

export const PROGRESS_CIRCLE_STYLE_ID = 'tsdi-progress-circle-styles';

/**
 * Circular progress skin.
 *
 * The ring is a conic gradient masked into a stroke, so the component keeps a
 * single percentage value as its semantic state and the browser paints it from
 * `--ui-progress-circle-percent`. Text surfaces ignore the ring and paint the
 * value label that is already in the template.
 */
export const PROGRESS_CIRCLE_CSS = `
.ui-progress-circle {
    display: inline-flex;
    align-items: center;
    gap: 0.5ch;
    min-width: 0;
    vertical-align: middle;
}
.ui-progress-circle-ring {
    position: relative;
    flex: none;
    width: var(--ui-progress-circle-size, 16px);
    height: var(--ui-progress-circle-size, 16px);
    border-radius: 50%;
    background: conic-gradient(
        var(--ui-progress-circle-fg, var(--ui-accent-fg, currentColor))
            calc(var(--ui-progress-circle-percent, 0) * 1%),
        var(--ui-progress-circle-track, var(--ui-border, #808080)) 0
    );
    -webkit-mask: radial-gradient(
        farthest-side,
        transparent calc(100% - var(--ui-progress-circle-stroke, 2px)),
        var(--ui-progress-circle-mask, #000) calc(100% - var(--ui-progress-circle-stroke, 2px))
    );
    mask: radial-gradient(
        farthest-side,
        transparent calc(100% - var(--ui-progress-circle-stroke, 2px)),
        var(--ui-progress-circle-mask, #000) calc(100% - var(--ui-progress-circle-stroke, 2px))
    );
}
.ui-progress-circle-value {
    color: var(--ui-current-fg, inherit);
    font-size: 0.9em;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}
.ui-progress-circle-label { color: var(--ui-muted-fg, inherit); }
.ui-progress-circle.is-success .ui-progress-circle-ring { --ui-progress-circle-fg: var(--ui-success-fg, #3fb950); }
.ui-progress-circle.is-warning .ui-progress-circle-ring { --ui-progress-circle-fg: var(--ui-warning-fg, #d29922); }
.ui-progress-circle.is-danger .ui-progress-circle-ring,
.ui-progress-circle.is-error .ui-progress-circle-ring { --ui-progress-circle-fg: var(--ui-danger-fg, #f85149); }
.ui-progress-circle.is-info .ui-progress-circle-ring { --ui-progress-circle-fg: var(--ui-link-fg, var(--ui-accent-fg, currentColor)); }
.ui-progress-circle.is-muted .ui-progress-circle-ring { --ui-progress-circle-fg: var(--ui-muted-fg, currentColor); }
.ui-progress-circle[data-appearance="indicator"] {
    position: relative;
    display: inline-grid;
    place-items: center;
}
.ui-progress-circle[data-appearance="indicator"] .ui-progress-circle-value {
    grid-area: 1 / 1;
    color: var(--ui-progress-circle-value-fg, var(--ui-current-fg, inherit));
    font-size: max(9px, calc(var(--ui-progress-circle-size, 24px) * 0.32));
    line-height: 1;
}
`;

export function installProgressCircleStyles(doc?: Document | null): void {
    installStyleSheet(doc, PROGRESS_CIRCLE_STYLE_ID, PROGRESS_CIRCLE_CSS);
}
