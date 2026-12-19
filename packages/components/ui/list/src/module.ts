import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { ScrollbarModule } from '../../scrollbar';
import { ListComponent } from './list';

@Module({
    imports: [IconModule, ScrollbarModule],
    declarations: [ListComponent],
    exports: [ListComponent]
})
export class ListModule {}
