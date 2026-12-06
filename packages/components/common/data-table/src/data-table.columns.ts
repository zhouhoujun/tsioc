import {
    DataTableCell,
    DataTableColumn,
    DataTableColumnState,
    DataTableSortDirection,
    DataTableViewColumn
} from './data-table.types';
import type { EventEmitter } from '@tsdi/components';
import { dataTableColumnWidthToken, dataTableFixedOffset } from './data-table.view';

/** Build the rendered column projection (widths, sticky offsets, sort state). */
export function buildDataTableColumns(
    columns: DataTableColumn[],
    widths: Record<string, number>,
    resizableColumns: boolean,
    sortDirection: (column: DataTableColumn) => DataTableSortDirection | '',
    order: string[] = [],
    hidden: string[] = [],
    sortPriority: (column: DataTableColumn) => number = () => 0
): DataTableViewColumn[] {
    const hiddenKeys = new Set([
        ...(Array.isArray(columns) ? columns : []).filter(column => column?.hidden).map(column => String(column.key)),
        ...(Array.isArray(hidden) ? hidden : []).map(String)
    ]);
    const source = (Array.isArray(columns) ? columns : []).filter(column => column && !hiddenKeys.has(String(column.key)));
    const orderKeys = (Array.isArray(order) ? order : []).map(String);
    const byKey = new Map(source.map(column => [String(column.key), column]));
    const ordered = [
        ...orderKeys.map(key => byKey.get(key)).filter(Boolean) as DataTableColumn[],
        ...source.filter(column => !orderKeys.includes(String(column.key)))
    ];
    const raw = ordered;
    const tokens = raw.map(column => dataTableColumnWidthToken(widths[String(column.key)] ?? column.width));
    return raw.map((column, index) => {
        const key = String(column.key);
        const sortable = column.sortable === true;
        const direction = sortable ? sortDirection(column) : '';
        const priority = direction ? sortPriority(column) : 0;
        const sortGlyph = direction
            ? ` ${direction === 'asc' ? '▲' : '▼'}${priority || ''}`
            : '';
        const fixed = column.fixed === 'left' || column.fixed === 'right' ? column.fixed : undefined;
        const width = widths[key] ?? column.width;
        const widthStyle = width == null
            ? undefined
            : { width: typeof width === 'number' ? `${width}px` : String(width) };
        const stickyStyle = fixed
            ? { '--ui-sticky-offset': dataTableFixedOffset(raw, tokens, index, fixed) }
            : undefined;
        const fixedClass = fixed ? `is-fixed-${fixed}` : '';
        const baseClass = [
            'ui-data-table-cell',
            `is-${column.align || 'left'}`,
            fixedClass
        ].filter(Boolean).join(' ');
        return {
            key,
            label: String(column.label ?? column.key),
            className: baseClass,
            cellClass: baseClass,
            cellStyle: stickyStyle,
            headerClass: [
                baseClass,
                sortable ? 'ui-data-table-sortable' : '',
                direction ? `is-sorted-${direction}` : ''
            ].filter(Boolean).join(' '),
            align: column.align || 'left',
            style: { ...(widthStyle || {}), ...(stickyStyle || {}) } as Record<string, string> | undefined,
            sortable,
            sortKey: column.sortKey || key,
            sortPriority: priority,
            sortGlyph,
            filterable: column.filterable === true,
            render: column.render,
            resizable: resizableColumns && column.resizable !== false
        } as DataTableViewColumn;
    });
}

/** Persistable layout after host/pointer changes. */
export function dataTableColumnState(
    columns: DataTableColumn[],
    order: string[],
    hidden: string[],
    widths: Record<string, number>
): DataTableColumnState {
    const keys = (Array.isArray(columns) ? columns : []).map(column => String(column?.key ?? ''));
    const orderKeys = (Array.isArray(order) ? order : []).map(String);
    const ordered = [
        ...orderKeys.filter(key => keys.includes(key)),
        ...keys.filter(key => !orderKeys.includes(key))
    ];
    const hiddenKeys = new Set([
        ...(Array.isArray(columns) ? columns : []).filter(column => column?.hidden).map(column => String(column.key)),
        ...(Array.isArray(hidden) ? hidden : []).map(String)
    ]);
    return { order: ordered, hidden: [...hiddenKeys], widths: { ...(widths || {}) } };
}

/** Effective width/style for a rendered column (header + cells). */
export function dataTableColumnStyle(
    columns: DataTableColumn[],
    widths: Record<string, number>,
    column: DataTableViewColumn
): Record<string, string> | undefined {
    const raw = (Array.isArray(columns) ? columns : [])
        .find(entry => String(entry?.key) === column.key);
    const width = widths[column.key] ?? raw?.width;
    const style = { ...(column.style || {}) };
    if (width == null) {
        delete style.width;
    } else {
        style.width = typeof width === 'number' ? `${width}px` : String(width);
    }
    return style;
}

export function dataTableCellStyle(
    columns: DataTableColumn[],
    widths: Record<string, number>,
    viewColumns: DataTableViewColumn[],
    cell: DataTableCell
): Record<string, string> | undefined {
    const column = viewColumns.find(entry => entry.key === cell.columnKey);
    return column ? dataTableColumnStyle(columns, widths, column) : cell.style;
}

export interface DataTableColumnLayoutHost {
    columnOrder: string[];
    hiddenColumns: string[];
    columnWidths: Record<string, number>;
    columnState: DataTableColumnState;
    columnChangeAction: EventEmitter<DataTableColumnState>;
}

/** Clear the controlled layout and persist the reset through the host. */
export function resetDataTableColumnLayout(host: DataTableColumnLayoutHost): DataTableColumnState {
    host.columnOrder = [];
    host.hiddenColumns = [];
    host.columnWidths = {};
    const state = host.columnState;
    host.columnChangeAction.emit(state);
    return state;
}

/** Keep fixed columns and the highest-priority columns within a responsive limit. */
export function responsiveDataTableColumns(
    columns: DataTableColumn[],
    maxColumns: number | string
): DataTableColumn[] {
    const limit = Math.floor(Number(maxColumns) || 0);
    const list = Array.isArray(columns) ? columns : [];
    if (limit <= 0 || list.length <= limit) {
        return list;
    }
    const ranked = list
        .map((column, index) => ({
            column,
            index,
            fixed: column?.fixed === 'left' || column?.fixed === 'right',
            priority: Number(column?.priority) || 0
        }))
        .sort((left, right) => {
            if (left.fixed !== right.fixed) {
                return left.fixed ? -1 : 1;
            }
            return left.priority - right.priority || left.index - right.index;
        });
    const keep = new Set(ranked.slice(0, limit).map(item => item.index));
    return list.filter((_column, index) => keep.has(index));
}
