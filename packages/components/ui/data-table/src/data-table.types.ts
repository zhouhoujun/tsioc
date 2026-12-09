export type DataTableAlign = 'left' | 'center' | 'right';

export type DataTableSortDirection = 'asc' | 'desc';

/** One sort criterion; `sorts` applies them in listed priority order. */
export interface DataTableSort {
    key: string;
    direction: DataTableSortDirection;
}

/** Persistable column layout emitted after pointer resizing. */
export interface DataTableColumnState {
    order: string[];
    hidden: string[];
    widths: Record<string, number>;
}

export interface DataTableColumn {
    key: string;
    label?: string;
    align?: DataTableAlign;
    width?: number | string;
    hidden?: boolean;
    /** Sort this column when its header is activated. */
    sortable?: boolean;
    /** Value key used for sorting when it differs from `key`. */
    sortKey?: string;
    /** Keep the column sticky at the left/right edge (browser skin). */
    fixed?: 'left' | 'right';
    /** Lower values are kept first when `maxColumns` is active. */
    priority?: number;
    /** Opt this column into pointer resizing; defaults to on when enabled. */
    resizable?: boolean;
    /** Host-driven filter row support; filtering is applied by `filters`. */
    filterable?: boolean;
    /** Custom cell text; receives the raw value, row and original row index. */
    render?: (value: any, row: DataTableRow, index: number) => any;
}

export type DataTableRow = Record<string, any>;

export interface DataTableCell {
    key: string;
    columnKey?: string;
    text: string;
    className: string;
    style?: Record<string, string>;
}

export interface DataTableViewColumn {
    key: string;
    label: string;
    className: string;
    headerClass: string;
    cellClass: string;
    align: DataTableAlign;
    style?: Record<string, string>;
    cellStyle?: Record<string, string>;
    sortable: boolean;
    sortKey?: string;
    sortPriority: number;
    /** Visible arrow + optional priority (multi-sort). */
    sortGlyph: string;
    filterable?: boolean;
    resizable: boolean;
    render?: (value: any, row: DataTableRow, index: number) => any;
}

export interface DataTableViewRow {
    key: string;
    index: number;
    cells: DataTableCell[];
    className: string;
    selected: boolean;
    checked: boolean;
    kind?: 'row' | 'group';
    groupLabel?: string;
    treeDepth?: number;
}

export interface DataTableColumnLayout {
    order: string[];
    hidden: string[];
    widths: Record<string, number>;
}

export interface DataTablePageRequest {
    page: number;
    pageSize: number;
    sortKey?: string;
    sortDirection?: DataTableSortDirection;
    /** Multi-column sort criteria in priority order. */
    sorts?: DataTableSort[];
    /** Active column filters; hosts that paginate server-side apply them remotely. */
    filters?: Record<string, string>;
    /** Controlled row selection, carried across server pages. */
    selection?: Array<string | number>;
    /** Controlled column layout so a server can persist it with the page. */
    columns?: DataTableColumnLayout;
}

export interface DataTablePage {
    rows: DataTableRow[];
    total?: number;
    error?: string;
}

export type DataTableSource = (request: DataTablePageRequest, signal: AbortSignal) => Promise<DataTablePage>;
