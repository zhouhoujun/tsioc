/**
 * Shared semantic tokens for the common component skins.
 *
 * Hosts can override any `--ui-*` token at their application root; component
 * variables keep their own `--ui-component-*` fallbacks. Keeping these values
 * in one sheet gives browser and terminal skins the same density, motion,
 * elevation and focus hierarchy.
 */
export const UI_DESIGN_TOKENS = `
:root {
    --ui-font-family: var(--ui-font-sans, system-ui, -apple-system, "Segoe UI", sans-serif);
    --ui-font-size-body: 14px;
    --ui-font-size-label: 12px;
    --ui-font-size-caption: 11px;
    --ui-line-height: 1.45;
    --ui-density-gap: 0.5ch;
    --ui-density-pad-x: 0.75ch;
    --ui-density-pad-y: 0.15em;
    --ui-density-control-height: 1.8em;
    --ui-density-row-height: 1.8em;
    --ui-density-font-size: 14px;
    --ui-density-label-size: 12px;
    --ui-density-row-pad-y: 0.15em;
    --ui-density-row-pad-x: 0.5ch;
    --ui-density-field-pad-x: 0.6ch;
    --ui-density-field-input-pad-y: 0.25em;
    --ui-density-tab-pad-y: 6px;
    --ui-density-tab-pad-x: 10px;
    --ui-density-menu-item-pad-y: 7px;
    --ui-density-menu-item-pad-x: 9px;
    --ui-density-toast-gap: 4px;
    --ui-density-toast-offset: 12px;
    --ui-space-1: 4px;
    --ui-space-2: 8px;
    --ui-space-3: 12px;
    --ui-space-4: 16px;
    --ui-bp-sm: 640px;
    --ui-bp-md: 768px;
    --ui-bp-lg: 1024px;
    --ui-touch-target: 24px;
    --ui-radius-sm: 4px;
    --ui-radius-md: 8px;
    --ui-radius-lg: 12px;
    --ui-elevation-1: 0 1px 2px rgba(15, 23, 42, 0.12);
    --ui-elevation-2: 0 8px 24px rgba(15, 23, 42, 0.18);
    --ui-focus-ring-width: 2px;
    --ui-focus-ring-offset: 1px;
    --ui-control-height: var(--ui-density-control-height, 1.8em);
    --ui-control-pad-x: var(--ui-density-field-pad-x, 0.6ch);
    --ui-control-pad-y: var(--ui-density-field-input-pad-y, 0.25em);
    --ui-control-radius: var(--ui-radius-md, 8px);
    --ui-control-affix-size: 1.6em;
}
`;
