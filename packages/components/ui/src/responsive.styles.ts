/**
 * Viewport/safe-area tokens shared by overlay widgets.
 *
 * Component style sheets use `var(--ui-overlay-max-*, calc(... fallback))` so
 * hosts that install only one widget still get phone/tablet clamping.
 */
export const UI_RESPONSIVE_CSS = `
:root {
    --ui-overlay-gutter: 8px;
    --ui-safe-top: env(safe-area-inset-top, 0px);
    --ui-safe-right: env(safe-area-inset-right, 0px);
    --ui-safe-bottom: env(safe-area-inset-bottom, 0px);
    --ui-safe-left: env(safe-area-inset-left, 0px);
    --ui-overlay-max-width: calc(100vw - var(--ui-safe-left) - var(--ui-safe-right) - 2 * var(--ui-overlay-gutter));
    --ui-overlay-max-height: calc(100vh - var(--ui-safe-top) - var(--ui-safe-bottom) - 2 * var(--ui-overlay-gutter));
}
/* Larger overlay gutters once there is room (tablet/desktop). */
@media (min-width: 641px) {
    :root { --ui-overlay-gutter: 12px; }
}
`;
