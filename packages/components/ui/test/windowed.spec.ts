import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { resolveWindowedRange, WindowedCursor } from '../windowed/src/windowed';

const ITEMS = Array.from({ length: 100 }, (_, index) => index);

@Suite('windowed helpers')
export class WindowedHelpersSpec {
    @Test('disabled virtualization renders the full range')
    disabled(): void {
        expect(resolveWindowedRange({
            enabled: false,
            total: 40,
            scrollTop: 800,
            rowHeight: 20,
            viewportHeight: 100,
            overscan: 4
        })).toEqual({
            start: 0,
            end: 40,
            rowHeight: 20,
            topHeight: 0,
            bottomHeight: 0
        });
    }

    @Test('missing viewport or size falls back to the full range')
    unmeasured(): void {
        expect(resolveWindowedRange({
            total: 12,
            scrollTop: 0,
            rowHeight: 18,
            overscan: 2
        }).end).toBe(12);
        expect(resolveWindowedRange({
            total: 12,
            scrollTop: 0,
            rowHeight: 18,
            viewportHeight: 0,
            overscan: 2
        }).end).toBe(12);
    }

    @Test('viewport height and overscan resolve the mounted rows and spacers')
    viewport(): void {
        expect(resolveWindowedRange({
            total: 100,
            scrollTop: 60,
            rowHeight: 20,
            viewportHeight: 100,
            overscan: 2
        })).toEqual({
            start: 1,
            end: 10,
            rowHeight: 20,
            topHeight: 20,
            bottomHeight: 1800
        });
    }

    @Test('explicit size keeps the window fixed and clamps at the end')
    explicitSize(): void {
        expect(resolveWindowedRange({
            total: 100,
            scrollTop: 200,
            rowHeight: 20,
            viewportHeight: 100,
            size: 10,
            overscan: 2
        })).toEqual({
            start: 8,
            end: 18,
            rowHeight: 20,
            topHeight: 160,
            bottomHeight: 1640
        });

        expect(resolveWindowedRange({
            total: 20,
            scrollTop: 10_000,
            rowHeight: 20,
            size: 10,
            overscan: 4
        })).toEqual({
            start: 10,
            end: 20,
            rowHeight: 20,
            topHeight: 200,
            bottomHeight: 0
        });
    }

    @Test('cursor slices, measures and moves by scroll position')
    cursor(): void {
        const cursor = new WindowedCursor({ size: 10, overscan: 2, rowHeight: 20 });

        expect(cursor.slice(ITEMS)).toEqual(ITEMS.slice(0, 10));
        expect(cursor.top()).toBe(0);
        expect(cursor.bottom(100)).toBe(1800);
        expect(cursor.contains(0)).toBe(true);
        expect(cursor.contains(9)).toBe(true);
        expect(cursor.contains(10)).toBe(false);

        cursor.update(200, 100);
        expect(cursor.start).toBe(8);
        expect(cursor.slice(ITEMS)).toEqual(ITEMS.slice(8, 18));
        expect(cursor.top()).toBe(160);
        expect(cursor.bottom(100)).toBe(1640);

        cursor.update(-40, 100);
        expect(cursor.start).toBe(0);
        cursor.update(10_000, 100);
        expect(cursor.start).toBe(90);
        expect(cursor.bottom(100)).toBe(0);
    }

    @Test('cursor centers on a row and resets')
    center(): void {
        const cursor = new WindowedCursor({ size: 10, overscan: 0, rowHeight: 18 });

        cursor.center(50, 100);
        expect(cursor.start).toBe(45);
        cursor.center(0, 100);
        expect(cursor.start).toBe(0);
        cursor.center(99, 100);
        expect(cursor.start).toBe(90);

        cursor.reset();
        expect(cursor.start).toBe(0);
    }
}
