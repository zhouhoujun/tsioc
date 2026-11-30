import { DataTableSort } from './data-table.types';

/** Complete controlled table state; pass a partial object to apply a slice. */
export interface DataTableState {
    page: number;
    pageSize: number;
    sorts: DataTableSort[];
    filters: Record<string, string>;
    selectedKeys: Array<string | number>;
    columnOrder: string[];
    hiddenColumns: string[];
    columnWidths: Record<string, number>;
}

export function snapshotDataTableState(table: any): DataTableState {
    return {
        page: Number(table?.currentPage) || 1,
        pageSize: Number(table?.pageSizeNumber) || 10,
        sorts: Array.isArray(table?.activeSorts) ? table.activeSorts.map((sort: any) => ({ ...sort })) : [],
        filters: { ...(table?.filters || {}) },
        selectedKeys: Array.isArray(table?.selectedKeys) ? [...table.selectedKeys] : [],
        columnOrder: Array.isArray(table?.columnOrder) ? [...table.columnOrder] : [],
        hiddenColumns: Array.isArray(table?.hiddenColumns) ? [...table.hiddenColumns] : [],
        columnWidths: { ...(table?.columnWidths || {}) }
    };
}

export function applyDataTableState(table: any, state: Partial<DataTableState> | null | undefined): void {
    if (!state) {
        return;
    }
    if (state.page !== undefined) { table.page = state.page; }
    if (state.pageSize !== undefined) { table.pageSize = state.pageSize; }
    if (state.sorts !== undefined) { table.sorts = Array.isArray(state.sorts) ? state.sorts.map(sort => ({ ...sort })) : []; table.multiSort = table.sorts.length > 0; }
    if (state.filters !== undefined) { table.filters = { ...(state.filters || {}) }; }
    if (state.selectedKeys !== undefined) { table.selectedKeys = Array.isArray(state.selectedKeys) ? [...state.selectedKeys] : []; }
    if (state.columnOrder !== undefined) { table.columnOrder = Array.isArray(state.columnOrder) ? [...state.columnOrder] : []; }
    if (state.hiddenColumns !== undefined) { table.hiddenColumns = Array.isArray(state.hiddenColumns) ? [...state.hiddenColumns] : []; }
    if (state.columnWidths !== undefined) { table.columnWidths = { ...(state.columnWidths || {}) }; }
}
