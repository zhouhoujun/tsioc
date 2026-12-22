/** Shared terminal/UI glyphs that are also the DOM fallback for icon slots. */
export const UI_GLYPHS = {
    close: '✕',
    chevronDown: '▾',
    chevronRight: '▸',
    check: '✓',
    indeterminate: '–',
    minus: '−',
    plus: '＋',
    dot: '•',
    circle: '○'
} as const;

export type UiGlyphName = keyof typeof UI_GLYPHS;

export function uiGlyph(name: UiGlyphName, fallback = ''): string {
    return UI_GLYPHS[name] || fallback;
}
