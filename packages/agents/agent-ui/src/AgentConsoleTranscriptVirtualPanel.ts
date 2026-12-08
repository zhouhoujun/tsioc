import type { AgentConsoleRenderedMessageItem } from './AgentConsoleMessageRenderers';

function itemRows(item: AgentConsoleRenderedMessageItem | undefined): number {
    return (item?.lines?.length || 0) + (item?.spacerBefore ? 1 : 0);
}

/** Rendered rows of the mounted transcript window. */
export function virtualWindowRows(items: readonly AgentConsoleRenderedMessageItem[]): number {
    let rows = 0;
    for (const item of items) {
        rows += itemRows(item);
    }
    return rows;
}

/** Index of the item containing one rendered row. */
export function messageIndexAtRow(
    items: readonly AgentConsoleRenderedMessageItem[],
    row: number
): number | undefined {
    if (!Number.isFinite(row) || row < 0) {
        return undefined;
    }
    const target = Math.floor(row);
    let cursor = 0;
    for (let index = 0; index < items.length; index += 1) {
        cursor += itemRows(items[index]);
        if (target < cursor) {
            return index;
        }
    }
    return items.length ? items.length - 1 : undefined;
}

/** Sum of rows rendered by the trailing window items. */
export function trailingMessageRows(items: readonly AgentConsoleRenderedMessageItem[], count: number): number {
    const limit = Math.max(0, Math.min(items.length, Math.floor(count) || 0));
    let rows = 0;
    for (let index = items.length - limit; index < items.length; index += 1) {
        rows += itemRows(items[index]);
    }
    return rows;
}
