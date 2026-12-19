import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { SearchListModule } from '../../search-list/src/module';
import { CommandPaletteComponent } from './command-palette';

@Module({
    imports: [IconModule, SearchListModule],
    declarations: [CommandPaletteComponent],
    exports: [CommandPaletteComponent]
})
export class CommandPaletteModule {}
