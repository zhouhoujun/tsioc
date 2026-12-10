/** Viewport-driven range used by large lists and tables. */
export interface WindowedOptions {
    /** Disable virtualization entirely (render the full range). */
    enabled?: boolean;
    total: number;
    scrollTop: number;
    rowHeight: number;
    /** Visible viewport height in pixels. Ignored when `size` is provided. */
    viewportHeight?: number;
    /** Explicit rendered row count (fixed-size windows). */
    size?: number;
    overscan: number;
}

export interface WindowedRange {
    start: number;
    end: number;
    rowHeight: number;
    topHeight: number;
    bottomHeight: number;
}

/**
 * Resolve the rendered row range for a virtualized list.
 *
 * Hosts own `scrollTop` and the viewport size; this only decides which rows are
 * mounted and how much spacer height keeps the native scrollbar honest. A
 * disabled window or a non-positive viewport renders the full range so callers
 * never lose rows when measurement is unavailable.
 */
export function resolveWindowedRange(options: WindowedOptions): WindowedRange {
    const total = Math.max(0, Math.floor(Number(options.total) || 0));
    const rowHeight = Math.max(1, Number(options.rowHeight) || 32);
    const size = options.size === undefined ? undefined : Math.max(0, Math.floor(Number(options.size) || 0));
    const viewportHeight = Math.max(0, Number(options.viewportHeight) || 0);
    if (options.enabled === false || (!size && !viewportHeight)) {
        return { start: 0, end: total, rowHeight, topHeight: 0, bottomHeight: 0 };
    }
    const overscan = Math.max(0, Number(options.overscan) || 0);
    const count = Math.max(1, size ?? (Math.ceil(viewportHeight / rowHeight) + overscan * 2));
    const maxStart = Math.max(0, total - count);
    const start = Math.max(0, Math.min(
        maxStart,
        Math.floor(Number(options.scrollTop) / rowHeight) - overscan
    ));
    const end = Math.min(total, start + count);
    return {
        start,
        end,
        rowHeight,
        topHeight: start * rowHeight,
        bottomHeight: (total - end) * rowHeight
    };
}

export interface WindowedCursorOptions {
    /** Number of rows kept mounted. */
    size?: number;
    overscan?: number;
    rowHeight?: number;
}

/**
 * Mutable fixed-height window cursor.
 *
 * A host owns one instance and calls `update()` from its scroll handler. The
 * cursor only stores the first mounted index; row data and DOM stay in the
 * host, so it is renderer-neutral and reactive-host friendly.
 */
export class WindowedCursor {
    readonly size: number;
    readonly overscan: number;
    readonly rowHeight: number;
    start = 0;

    constructor(options: WindowedCursorOptions = {}) {
        this.size = Math.max(1, Number(options.size) || 200);
        this.overscan = Math.max(0, Number(options.overscan) || 0);
        this.rowHeight = Math.max(1, Number(options.rowHeight) || 18);
    }

    reset(): void {
        this.start = 0;
    }

    slice<T>(items: readonly T[]): T[] {
        return items.slice(this.start, this.start + this.size);
    }

    top(): number {
        return this.start * this.rowHeight;
    }

    bottom(total: number): number {
        return Math.max(0, total - this.start - this.size) * this.rowHeight;
    }

    contains(index: number): boolean {
        return index >= this.start && index < this.start + this.size;
    }

    update(scrollTop: number, total: number): void {
        const top = Math.max(0, Number(scrollTop) || 0);
        const maxStart = Math.max(0, total - this.size);
        const next = Math.max(0, Math.min(
            maxStart,
            Math.floor(top / this.rowHeight) - this.overscan
        ));
        if (next !== this.start) {
            this.start = next;
        }
    }

    center(index: number, total: number): void {
        const maxStart = Math.max(0, total - this.size);
        const next = Math.max(0, Math.min(maxStart, index - Math.floor(this.size / 2)));
        if (next !== this.start) {
            this.start = next;
        }
    }
}
