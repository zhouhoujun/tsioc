import { installStyleSheet } from '@tsdi/components/ui/common';

export const TOAST_STACK_STYLE_ID = 'tsdi-toast-stack-styles';

export const TOAST_STACK_CSS = `
.console-toast-stack {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--ui-density-toast-gap, 4px);
    min-width: 0;
}
.console-toast-stack[hidden] { display: none; }
.console-toast-card {
    display: flex;
    flex-direction: column;
    gap: 0.25em;
    min-width: 18ch;
    max-width: 100%;
    padding: 0.45em 0.7em;
    border: 1px solid var(--ui-border, currentColor);
    border-inline-start: 3px solid var(--ui-tone-bg, var(--ui-border, currentColor));
    border-radius: var(--ui-radius, 8px);
    background: var(--ui-popover-bg, var(--ui-dialog-bg, var(--ui-card-bg, var(--ui-bg, Canvas))));
    color: var(--ui-fg, inherit);
    box-shadow: var(--ui-elevation-2, 0 8px 24px #0f172a2e);
}
.console-toast {
    display: flex;
    align-items: baseline;
    gap: 0.5ch;
    min-width: 0;
}
.toast-message { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.console-toast[data-tone="success"] .toast-message { color: var(--ui-success-fg, inherit); }
.console-toast[data-tone="error"] .toast-message { color: var(--ui-danger-fg, inherit); }
.console-toast[data-tone="warning"] .toast-message { color: var(--ui-warning-fg, #b45309); }
.toast-action {
    flex: none;
    color: var(--ui-link-fg, var(--ui-accent-fg, inherit));
    cursor: pointer;
}
.toast-action:focus-visible,
.toast-close:focus-visible {
    outline: 2px solid var(--ui-focus-ring, currentColor);
    outline-offset: 1px;
}
.toast-action-error { color: var(--ui-danger-fg, inherit); font-size: 0.85em; }
.toast-close {
    flex: none;
    color: var(--ui-muted-fg, inherit);
    cursor: pointer;
}
`;

export function installToastStackStyles(doc?: Document | null): void {
    installStyleSheet(doc, TOAST_STACK_STYLE_ID, TOAST_STACK_CSS);
}
