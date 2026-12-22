import expect = require('expect');
import { resolveStripWindow } from '../common/strip-window';

const widthOf = (_index: number) => 10;

describe('resolveStripWindow', () => {
    it('returns an empty window for an empty strip', () => {
        expect(resolveStripWindow({ count: 0, widthOf, active: 0, budget: 100 })).toEqual({
            start: 0, end: 0, canBack: false, canForward: false, backStart: 0
        });
    });

    it('shows every item when they fit', () => {
        expect(resolveStripWindow({ count: 5, widthOf, active: 2, budget: 100 })).toEqual({
            start: 0, end: 5, canBack: false, canForward: false, backStart: 0
        });
    });

    it('keeps the active item visible and pages by whole items', () => {
        const window = resolveStripWindow({ count: 12, widthOf, active: 10, budget: 30 });
        expect(window.start).toBeLessThanOrEqual(10);
        expect(window.end).toBeGreaterThan(10);
        expect(window.end - window.start).toBe(3);
        expect(window.canBack).toBe(true);
        expect(window.canForward).toBe(false);
        expect(window.backStart).toBeLessThan(window.start);
    });

    it('honours a manual page start', () => {
        const window = resolveStripWindow({ count: 12, widthOf, active: 11, budget: 30, start: 0 });
        expect(window.start).toBe(0);
        expect(window.end).toBe(3);
        expect(window.canBack).toBe(false);
        expect(window.canForward).toBe(true);
    });

    it('always shows at least the active item in a one-item budget', () => {
        const window = resolveStripWindow({ count: 4, widthOf, active: 2, budget: 1 });
        expect(window.start).toBe(2);
        expect(window.end).toBe(3);
        expect(window.canBack).toBe(true);
        expect(window.canForward).toBe(true);
    });
});
