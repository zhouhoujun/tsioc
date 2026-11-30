import { DataTableRow, DataTableViewColumn } from './data-table.types';
import { formatDataTableCell } from './data-table.view';

export type DataTableExportFormat = 'csv' | 'json';

function csvCell(value: string): string {
    return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Serialize the current view rows using the visible column order and renderers. */
export function serializeDataTableRows(
    rows: DataTableRow[],
    columns: DataTableViewColumn[],
    format: DataTableExportFormat = 'csv'
): string {
    const visible = Array.isArray(columns) ? columns : [];
    if (format === 'json') {
        const data = (rows || []).map((row, index) => Object.fromEntries(
            visible.map(column => [column.key, formatDataTableCell(column, row, index)])
        ));
        return JSON.stringify(data, null, 2);
    }
    const lines = [visible.map(column => csvCell(column.label || column.key)).join(',')];
    (rows || []).forEach((row, index) => {
        lines.push(visible.map(column => csvCell(formatDataTableCell(column, row, index))).join(','));
    });
    return lines.join('\n');
}
