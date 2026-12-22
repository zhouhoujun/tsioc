/**
 * Shared responsive rules for renderer-neutral widgets.
 *
 * CSS owns the visual breakpoints; these helpers cover the parts CSS cannot:
 * clamping pointer-positioned overlays (context menus) and exposing a stable
 * viewport mode for hosts/tests. Terminal renderers keep their own layout.
 */
export const UI_RESPONSIVE_BREAKPOINTS = {
    /** Phones (portrait phones and narrow split windows). */
    phoneMax: 640,
    /** Tablets (portrait tablets and small laptop windows). */
    tabletMax: 1024
} as const;

export type UiResponsiveMode = 'phone' | 'tablet' | 'desktop';

export function resolveUiResponsiveMode(width: number): UiResponsiveMode {
    const value = Number(width);
    if (!Number.isFinite(value) || value <= 0) {
        return 'desktop';
    }
    if (value <= UI_RESPONSIVE_BREAKPOINTS.phoneMax) {
        return 'phone';
    }
    if (value <= UI_RESPONSIVE_BREAKPOINTS.tabletMax) {
        return 'tablet';
    }
    return 'desktop';
}

export interface UiOverlayPositionInput {
    x: number;
    y: number;
    width: number;
    height: number;
    viewportWidth: number;
    viewportHeight: number;
    /** Minimum gap from every viewport edge (safe-area aware). */
    margin?: number;
    topInset?: number;
    bottomInset?: number;
}

export interface UiOverlayPosition {
    x: number;
    y: number;
}

/**
 * Keep a fixed-position overlay inside the viewport. The menu is anchored at
 * the pointer; when it would overflow the right/bottom edge we flip it back
 * before clamping to the margin. Zero-sized measurements (JSDOM/terminal)
 * leave the requested position untouched.
 */
export function clampUiOverlayPosition(input: UiOverlayPositionInput): UiOverlayPosition {
    const requestedMargin = Number(input.margin);
    const margin = input.margin == null || !Number.isFinite(requestedMargin)
        ? 8
        : Math.max(0, requestedMargin);
    const top = margin + Math.max(0, Number(input.topInset) || 0);
    const bottom = margin + Math.max(0, Number(input.bottomInset) || 0);
    const viewWidth = Math.max(0, Number(input.viewportWidth) || 0);
    const viewHeight = Math.max(0, Number(input.viewportHeight) || 0);
    const width = Math.max(0, Number(input.width) || 0);
    const height = Math.max(0, Number(input.height) || 0);
    let x = Number(input.x) || 0;
    let y = Number(input.y) || 0;
    if (!viewWidth || !viewHeight || (!width && !height)) {
        return { x, y };
    }
    if (x + width > viewWidth - margin) {
        x = x - width;
    }
    if (y + height > viewHeight - bottom) {
        y = y - height;
    }
    x = Math.max(margin, Math.min(x, viewWidth - width - margin));
    y = Math.max(top, Math.min(y, viewHeight - height - bottom));
    return { x: Math.round(x), y: Math.round(y) };
}
