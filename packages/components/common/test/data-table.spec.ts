import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DataTableComponent, DataTableModule } from '../data-table';

@Component({
    selector: 'data-table-host',
    imports: [DataTableComponent],
    template: `
    <ui-data-table :columns="columns" :rows="rows"
        @sortAction="onSort" @rowAction="onRow" @selectionAction="onSelection"
        rowKey="id" selectedKey="b" caption="Users" selectable editable
        @editAction="onEdit" :editValidateAction="validateEdit" :groupBy="groupBy" stickyHeader dense></ui-data-table>`
})
class DataTableHostComponent {
    columns = [
        { key: 'name', label: 'Name', sortable: true },
        { key: 'role', label: 'Role' }
    ];
    rows = [
        { id: 'b', name: 'beta', role: 'writer' },
        { id: 'a', name: 'alpha', role: 'reader' }
    ];
    sorted = '';
    picked = '';
    selection: string[] = [];
    onSort = ([key, direction]: [string, string]) => { this.sorted = `${key}:${direction}`; };
    onRow = ([row]: [any, number]) => { this.picked = row.id; };
    edited: any[] = [];
    onSelection = ([keys]: [string[], any[]]) => { this.selection = keys.slice(); };
    onEdit = ([row, columnKey, value]: [any, string, string]) => { this.edited.push([row.id, columnKey, value]); };
    validateEdit = (_row: any, _columnKey: string, value: string) => value === 'bad' ? 'Invalid value' : undefined;
    groupBy?: (row: any) => string;
}

@Suite('common data table')
export class DataTableTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(DataTableHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, DataTableModule],
            providers: [{
                provide: DOCUMENT,
                useFactory: () => {
                    const { JSDOM } = require('jsdom');
                    return new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
                }
            }]
        });
    }

    @After()
    async clean() {
        await this.ctx.close();
    }

    protected async mount(): Promise<ComponentRef<DataTableHostComponent>> {
        const ref = this.ctx.get(ComponentFactory).create(DataTableHostComponent, {
            injector: this.ctx
        }) as ComponentRef<DataTableHostComponent>;
        await ref.render();
        await Promise.resolve();
        return ref;
    }

    @Test('controlled state applies page, filters, selection and columns')
    async controlledState() {
        const ref = await this.mount();
        const table = ref.hostView.query(DataTableComponent) as ComponentRef<DataTableComponent>;
        table.instance.state = {
            page: 2,
            pageSize: 1,
            sorts: [{ key: 'name', direction: 'asc' }],
            filters: { name: 'a' },
            selectedKeys: ['b'],
            columnOrder: ['role', 'name'],
            hiddenColumns: ['role'],
            columnWidths: { name: 120 }
        };
        expect(table.instance.page).toEqual(2);
        expect(table.instance.pageSize).toEqual(1);
        expect(table.instance.filters).toEqual({ name: 'a' });
        expect(table.instance.selectedKeys).toEqual(['b']);
        expect(table.instance.columnOrder).toEqual(['role', 'name']);
        expect(table.instance.hiddenColumns).toEqual(['role']);
        expect(table.instance.columnWidths).toEqual({ name: 120 });
        expect(table.instance.state.page).toEqual(2);
        expect(table.instance.state.sorts).toEqual([{ key: 'name', direction: 'asc' }]);
    }

    @Test('maxColumns keeps fixed and high-priority columns')
    async responsiveColumns() {
        const ref = await this.mount();
        const table = ref.hostView.query(DataTableComponent) as ComponentRef<DataTableComponent>;
        table.instance.columns = [
            { key: 'name', label: 'Name', priority: 0 },
            { key: 'role', label: 'Role', priority: 5 },
            { key: 'status', label: 'Status', priority: 1 },
            { key: 'owner', label: 'Owner', priority: 9, fixed: 'right' }
        ];
        table.instance.maxColumns = 2;
        expect(table.instance.viewColumns.map(column => column.key)).toEqual(['name', 'owner']);
        table.instance.maxColumns = 0;
        expect(table.instance.viewColumns.map(column => column.key)).toEqual(['name', 'role', 'status', 'owner']);
    }

    @Test('exports the current view as CSV and JSON')
    async exports() {
        const ref = await this.mount();
        const table = ref.hostView.query(DataTableComponent) as ComponentRef<DataTableComponent>;
        const csv = table.instance.exportRows('csv');
        expect(csv.split('\n')[0]).toEqual('Name,Role');
        expect(csv).toContain('beta,writer');
        const json = JSON.parse(table.instance.exportRows('json'));
        expect(json[0]).toEqual({ name: 'beta', role: 'writer' });
    }

    @Test('sorts rows through sortable headers and exposes aria-sort')
    async sortsRows() {
        const ref = await this.mount();
        const host = ref.instance as DataTableHostComponent;
        const table = ref.hostView.query(DataTableComponent) as ComponentRef<DataTableComponent>;
        const root = table.hostView.rootNodes[0] as HTMLElement;
        const rowNames = () => Array.from(root.querySelectorAll('.ui-data-table-row') as NodeListOf<HTMLElement>)
            .map(row => row.textContent?.trim());

        expect(root.textContent).toContain('Users');
        expect(root.classList.contains('is-sticky')).toBe(true);
        expect(root.classList.contains('is-dense')).toBe(true);
        expect(rowNames()[0]).toContain('beta');
        expect(root.querySelector('.ui-data-table-row.is-selected')?.textContent).toContain('beta');

        const header = root.querySelector('.ui-data-table-sortable') as HTMLElement;
        expect(header).toBeTruthy();
        header.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(host.sorted).toBe('name:asc');
        expect(header.getAttribute('aria-sort')).toBe('ascending');
        expect(rowNames()[0]).toContain('alpha');

        header.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(host.sorted).toBe('name:desc');
        expect(header.getAttribute('aria-sort')).toBe('descending');
        expect(rowNames()[0]).toContain('beta');

        (root.querySelector('.ui-data-table-row') as HTMLElement).click();
        expect(host.picked).toBe('b');
    }

    @Test('edits a cell through double-click and commits with Enter')
    async editsCell() {
        const ref = await this.mount();
        const host = ref.instance as DataTableHostComponent;
        const table = ref.hostView.query(DataTableComponent) as ComponentRef<DataTableComponent>;
        const root = table.hostView.rootNodes[0] as HTMLElement;
        const cell = root.querySelector('.ui-data-table-row .is-data-cell') as HTMLElement;
        cell.click();
        cell.click();
        for (let i = 0; i < 4; i++) await Promise.resolve();
        const current = root.querySelector('.ui-data-table-row .is-data-cell') as HTMLElement;
        const input = current.querySelector('.ui-data-table-edit') as HTMLInputElement;
        expect(!!input).toEqual(true);
        input.value = 'updated';
        input.dispatchEvent(new (this.ctx.get(DOCUMENT) as Document).defaultView!.Event('input', { bubbles: true }));
        input.dispatchEvent(new (this.ctx.get(DOCUMENT) as Document).defaultView!.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        for (let index = 0; index < 4; index++) await Promise.resolve();
        expect(host.edited).toEqual([['b', 'name', 'updated']]);
        const committed = root.querySelector('.ui-data-table-row .is-data-cell') as HTMLElement;
        expect(committed.querySelector('.ui-data-table-edit')).toBeFalsy();
    }

    @Test('renders hierarchical tree rows with indentation and row actions')
    async treeRows() {
        const ref = await this.mount();
        const host = ref.instance as DataTableHostComponent;
        const table = ref.hostView.query(DataTableComponent) as ComponentRef<DataTableComponent>;
        table.instance.rows = [
            { id: 'parent', name: 'Parent', role: 'group', children: [
                { id: 'child', name: 'Child', role: 'leaf' }
            ] }
        ];
        table.instance.treeRows = true;
        for (let index = 0; index < 4; index++) await Promise.resolve();
        const root = ((table.instance as any).elementRef?.nativeElement?.querySelector?.('.ui-data-table') || table.hostView.rootNodes[0]) as HTMLElement;
        const rows = Array.from(root.querySelectorAll('.ui-data-table-row')) as HTMLElement[];
        expect(rows.length).toEqual(2);
        expect(rows[1].textContent).toContain('Child');
        expect(rows[1].textContent).toContain('  Child');
        rows[1].click();
        expect(host.picked).toEqual('child');
    }

    @Test('renders group headers before each grouped row run')
    async groupsRows() {
        const ref = await this.mount();
        const table = ref.hostView.query(DataTableComponent) as ComponentRef<DataTableComponent>;
        table.instance.groupBy = row => row.role;
        for (let index = 0; index < 4; index++) await Promise.resolve();
        const root = ((table.instance as any).elementRef?.nativeElement?.querySelector?.('.ui-data-table') || table.hostView.rootNodes[0]) as HTMLElement;
        const labels = Array.from(root.querySelectorAll('.ui-data-table-group-label')).map(node => node.textContent?.trim());
        expect(labels).toEqual(['writer', 'reader']);
        expect(root.querySelectorAll('.ui-data-table-row').length).toEqual(2);
    }

    @Test('keeps the editor open when validation rejects the value')
    async validatesEdit() {
        const ref = await this.mount();
        const host = ref.instance as DataTableHostComponent;
        const table = ref.hostView.query(DataTableComponent) as ComponentRef<DataTableComponent>;
        const root = table.hostView.rootNodes[0] as HTMLElement;
        const cell = root.querySelector('.ui-data-table-row .is-data-cell') as HTMLElement;
        cell.click();
        cell.click();
        for (let index = 0; index < 4; index++) await Promise.resolve();
        let input = root.querySelector('.ui-data-table-row .is-data-cell .ui-data-table-edit') as HTMLInputElement;
        input.value = 'bad';
        input.dispatchEvent(new (this.ctx.get(DOCUMENT) as Document).defaultView!.Event('input', { bubbles: true }));
        input.dispatchEvent(new (this.ctx.get(DOCUMENT) as Document).defaultView!.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        for (let index = 0; index < 4; index++) await Promise.resolve();
        input = root.querySelector('.ui-data-table-row .is-data-cell .ui-data-table-edit') as HTMLInputElement;
        expect(!!input).toEqual(true);
        expect(input.getAttribute('aria-invalid')).toEqual('true');
        expect(root.querySelector('.ui-data-table-edit-error')?.textContent).toContain('Invalid value');
        expect(host.edited).toEqual([]);

        input.value = 'ok';
        input.dispatchEvent(new (this.ctx.get(DOCUMENT) as Document).defaultView!.Event('input', { bubbles: true }));
        input.dispatchEvent(new (this.ctx.get(DOCUMENT) as Document).defaultView!.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        for (let index = 0; index < 4; index++) await Promise.resolve();
        expect(host.edited).toEqual([['b', 'name', 'ok']]);
    }

    @Test('shows loading state instead of empty state')
    async loadingState() {
        const ref = await this.mount();
        const table = ref.hostView.query(DataTableComponent) as ComponentRef<DataTableComponent>;
        const root = table.hostView.rootNodes[0] as HTMLElement;
        const content = root.querySelector('.ui-data-table-content') as HTMLElement;

        table.instance.rows = [];
        table.instance.loading = true;
        await Promise.resolve();

        expect(content.getAttribute('aria-busy')).toBe('true');
        expect(content.getAttribute('role')).toEqual('table');
        expect(root.querySelector('.ui-data-table-loading')?.textContent).toContain('Loading');
        expect(root.querySelector('.ui-data-table-empty')).toBeFalsy();
    }

    @Test('filters rows through filterable column inputs')
    async columnFilters() {
        const ref = await this.mount();
        const table = ref.hostView.query(DataTableComponent) as ComponentRef<DataTableComponent>;
        table.instance.columns = [
            { key: 'name', label: 'Name', filterable: true },
            { key: 'role', label: 'Role', filterable: true }
        ];
        table.instance.rows = [
            { id: 'b', name: 'beta', role: 'writer' },
            { id: 'a', name: 'alpha', role: 'reader' },
            { id: 'c', name: 'alpine', role: 'writer' }
        ];
        await Promise.resolve();
        await Promise.resolve();
        const root = ref.hostView.rootNodes[0] as HTMLElement;
        const filters = Array.from(root.querySelectorAll('.ui-data-table-filter')) as HTMLInputElement[];
        expect(filters.length).toBe(2);

        filters[0].value = 'alp';
        filters[0].dispatchEvent(new (this.ctx.get(DOCUMENT) as any).defaultView.Event('input', { bubbles: true }));
        await Promise.resolve();
        await Promise.resolve();
        expect(root.querySelectorAll('.ui-data-table-row').length).toBe(2);

        filters[1].value = 'reader';
        filters[1].dispatchEvent(new (this.ctx.get(DOCUMENT) as any).defaultView.Event('input', { bubbles: true }));
        await Promise.resolve();
        await Promise.resolve();
        expect(root.querySelectorAll('.ui-data-table-row').length).toBe(1);
        expect(root.textContent).toContain('alpha');

        const clear = root.querySelector('.ui-data-table-filter-clear') as HTMLElement;
        expect(clear).toBeTruthy();
        clear.click();
        await Promise.resolve();
        await Promise.resolve();
        expect(table.instance.filters).toEqual({});
        expect(root.querySelectorAll('.ui-data-table-row').length).toBe(3);
    }

    @Test('multi-select toggles rows and reports the tri-state select-all')
    async multiSelect() {
        const ref = await this.mount();
        const host = ref.instance as DataTableHostComponent;
        const table = ref.hostView.query(DataTableComponent) as ComponentRef<DataTableComponent>;
        const root = table.hostView.rootNodes[0] as HTMLElement;
        const header = root.querySelector('.ui-data-table-head .ui-data-table-check') as HTMLElement;
        const rowChecks = () => Array.from(root.querySelectorAll('.ui-data-table-row .ui-data-table-check')) as HTMLElement[];

        expect(header.getAttribute('role')).toEqual('checkbox');
        expect(header.getAttribute('aria-label')).toEqual('Select all rows');
        expect(header.getAttribute('aria-checked')).toEqual('false');
        expect(rowChecks()[0].getAttribute('aria-label')).toEqual('Select row 1');

        rowChecks()[0].click();
        await Promise.resolve();
        expect(host.selection).toEqual(['b']);
        // Toggling the checkbox must not also fire the row action.
        expect(host.picked).toEqual('');
        expect(rowChecks()[0].getAttribute('aria-checked')).toEqual('true');
        expect(header.getAttribute('aria-checked')).toEqual('mixed');

        header.click();
        await Promise.resolve();
        expect(host.selection.sort()).toEqual(['a', 'b']);
        expect(header.getAttribute('aria-checked')).toEqual('true');
        expect(rowChecks().every(check => check.getAttribute('aria-checked') === 'true')).toEqual(true);

        header.click();
        await Promise.resolve();
        expect(host.selection).toEqual([]);
        expect(header.getAttribute('aria-checked')).toEqual('false');
    }

    @Test('host-provided error is exposed without an async source')
    hostError() {
        const table = new DataTableComponent();
        expect(table.asyncError).toEqual('');
        table.error = 'Failed to load table data';
        expect(table.asyncError).toEqual('Failed to load table data');
        table.error = '';
        expect(table.asyncError).toEqual('');
    }
}
