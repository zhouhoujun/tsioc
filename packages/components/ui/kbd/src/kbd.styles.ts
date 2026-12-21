import { installStyleSheet } from '@tsdi/components/ui/common';

export const KBD_STYLE_ID = 'tsdi-kbd-styles';

/** Variant skin for the shared keyboard hint (opencode `keybind`). */
export const KBD_CSS = `
.ui-kbd.is-ghost .ui-kbd-key { border-color: transparent; background: transparent; }
.ui-kbd.is-outline .ui-kbd-key { background: transparent; border-color: var(--ui-border, currentColor); }
`;

export function installKbdStyles(doc?: Document | null): void {
    installStyleSheet(doc, KBD_STYLE_ID, KBD_CSS);
}
