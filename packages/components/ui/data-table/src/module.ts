import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { PaginationModule } from '../../pagination/src/module';
import { DataTableComponent } from './data-table';
import { DataTableColumnChooserComponent } from './data-table.column-chooser';
import { DataTableColumnsButtonComponent } from './data-table.columns-button';

@Module({
    imports: [IconModule, PaginationModule],
    declarations: [DataTableComponent, DataTableColumnChooserComponent, DataTableColumnsButtonComponent],
    exports: [DataTableComponent, DataTableColumnChooserComponent, DataTableColumnsButtonComponent]
})
export class DataTableModule {}
