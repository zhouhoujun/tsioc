import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { serializeDataTableRows } from '../data-table';

const columns = [
    { key: 'name', label: 'Name' },
    { key: 'note', label: 'Note' }
] as any;

@Suite('common data-table export')
export class DataTableExportTest {
    @Test('escapes CSV cells and uses visible labels')
    csv() {
        const csv = serializeDataTableRows([
            { name: 'Ada, "A"', note: 'line1\nline2' },
            { name: 'Grace', note: 'plain' }
        ], columns, 'csv');
        expect(csv).toEqual('Name,Note\n"Ada, ""A""","line1\nline2"\nGrace,plain');
    }

    @Test('projects JSON export through the column renderers')
    json() {
        const json = serializeDataTableRows([
            { name: 'Ada', note: 'first' }
        ], [
            { key: 'name', label: 'Name', render: (value: any) => `Ms. ${value}` }
        ] as any, 'json');
        expect(JSON.parse(json)).toEqual([{ name: 'Ms. Ada' }]);
    }
}
