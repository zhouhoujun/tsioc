import { Module } from '@tsdi/ioc';
import { ContextMenuComponent } from './context-menu';

@Module({
    declarations: [ContextMenuComponent],
    exports: [ContextMenuComponent]
})
export class ContextMenuModule {}
