import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    clampUiOverlayPosition,
    resolveUiResponsiveMode,
    UI_RESPONSIVE_BREAKPOINTS
} from '../common/responsive';

@Suite('responsive helpers')
export class ResponsiveHelpersSpec {
    @Test('classifies phone, tablet and desktop widths')
    modes(): void {
        expect(resolveUiResponsiveMode(0)).toBe('desktop');
        expect(resolveUiResponsiveMode(390)).toBe('phone');
        expect(resolveUiResponsiveMode(UI_RESPONSIVE_BREAKPOINTS.phoneMax)).toBe('phone');
        expect(resolveUiResponsiveMode(UI_RESPONSIVE_BREAKPOINTS.phoneMax + 1)).toBe('tablet');
        expect(resolveUiResponsiveMode(1024)).toBe('tablet');
        expect(resolveUiResponsiveMode(1025)).toBe('desktop');
    }

    @Test('flips and clamps a pointer menu inside the viewport')
    flipped(): void {
        const position = clampUiOverlayPosition({
            x: 370,
            y: 820,
            width: 180,
            height: 140,
            viewportWidth: 390,
            viewportHeight: 844,
            margin: 8
        });
        expect(position.x).toBe(190);
        expect(position.y).toBe(680);
    }

    @Test('keeps an in-bounds position and respects safe-area insets')
    insets(): void {
        expect(clampUiOverlayPosition({
            x: 20,
            y: 40,
            width: 120,
            height: 100,
            viewportWidth: 390,
            viewportHeight: 844,
            margin: 8
        })).toEqual({ x: 20, y: 40 });

        const position = clampUiOverlayPosition({
            x: 20,
            y: 2,
            width: 120,
            height: 100,
            viewportWidth: 390,
            viewportHeight: 844,
            margin: 8,
            topInset: 40
        });
        expect(position.y).toBe(48);
    }

    @Test('zero-sized measurements leave the requested position untouched')
    unmeasured(): void {
        expect(clampUiOverlayPosition({
            x: 12,
            y: 18,
            width: 0,
            height: 0,
            viewportWidth: 0,
            viewportHeight: 0
        })).toEqual({ x: 12, y: 18 });
    }

    @Test('honours an explicit zero edge margin')
    zeroMargin(): void {
        expect(clampUiOverlayPosition({
            x: 0, y: 0, width: 100, height: 100,
            viewportWidth: 390, viewportHeight: 844, margin: 0
        })).toEqual({ x: 0, y: 0 });
    }
}
