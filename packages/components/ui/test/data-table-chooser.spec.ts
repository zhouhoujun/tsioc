import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { DataTableColumnChooserComponent, DataTableColumnsButtonComponent } from '../data-table';

@Suite('common data table column chooser')
export class DataTableChooserTest {
    columns = [
        { key: 'name', label: 'Name' },
        { key: 'role', label: 'Role' },
        { key: 'status', label: 'Status' }
    ];

    @Test('chooser labels localize through UI_I18N')
    async i18n() {
        const chooser = new DataTableColumnChooserComponent();
        const button = new DataTableColumnsButtonComponent();
        const translate = (key: string) => ({
            'ui.common.columns': 'Spalten',
            'ui.common.reset': 'Zurücksetzen',
            'ui.common.moveUp': 'Nach oben',
            'ui.common.moveDown': 'Nach unten'
        } as Record<string, string>)[key];
        (chooser as any).i18n = { translate };
        (button as any).i18n = { translate };
        expect(chooser.titleText).toEqual('Spalten');
        expect(chooser.resetLabelText).toEqual('Zurücksetzen');
        expect(chooser.moveUpLabelText).toEqual('Nach oben');
        expect(chooser.moveDownLabelText).toEqual('Nach unten');
        expect(button.labelText).toEqual('Spalten');
        (chooser as any).i18n = { translate: () => undefined };
        expect(chooser.resetLabelText).toEqual('Reset');
    }

    @Test('toggles visibility, reorders columns and resets the layout')
    async controls() {
        const chooser = new DataTableColumnChooserComponent();
        chooser.columns = this.columns;
        const states: any[] = [];
        chooser.changeAction.subscribe(state => states.push(state));
        expect(chooser.items.map(item => item.key)).toEqual(['name', 'role', 'status']);

        chooser.toggle('role');
        expect(chooser.hiddenColumns).toEqual(['role']);
        expect(states[0].hidden).toEqual(['role']);

        chooser.move('status', -1);
        expect(chooser.items.map(item => item.key)).toEqual(['name', 'status', 'role']);
        expect(states[1].order).toEqual(['name', 'status', 'role']);

        chooser.reset();
        expect(chooser.hiddenColumns).toEqual([]);
        expect(chooser.columnOrder).toEqual([]);
        expect(chooser.items.map(item => item.key)).toEqual(['name', 'role', 'status']);
    }

    @Test('keyboard Space toggles a column checkbox')
    async keyboard() {
        const chooser = new DataTableColumnChooserComponent();
        chooser.columns = this.columns;
        chooser.checkKeydown({ key: ' ', preventDefault() { } }, 'name');
        expect(chooser.hiddenColumns).toEqual(['name']);
    }
}
