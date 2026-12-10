import { resolveWindowedRange } from '../../windowed/src/windowed';

export interface DataTableVirtualOptions {
    enabled: boolean;
    paginated: boolean;
    total: number;
    scrollTop: number;
    viewportHeight: number;
    rowHeight: number;
    overscan: number;
}

export interface DataTableVirtualWindow {
    start: number;
    end: number;
    rowHeight: number;
    topHeight: number;
    bottomHeight: number;
}

/**
 * Compute the rendered row window. Hosts drive `scrollTop`/`viewportHeight`;
 * pagination disables virtualization because pages already bound the row set.
 * The range math is shared with other virtualized surfaces through
 * `@tsdi/components/ui/windowed`.
 */
export function resolveDataTableVirtualWindow(options: DataTableVirtualOptions): DataTableVirtualWindow {
    return resolveWindowedRange({
        enabled: options.enabled && !options.paginated,
        total: options.total,
        scrollTop: options.scrollTop,
        viewportHeight: options.viewportHeight,
        rowHeight: options.rowHeight,
        overscan: options.overscan
    });
}
